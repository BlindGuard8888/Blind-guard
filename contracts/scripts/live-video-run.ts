
import { writeFileSync } from 'node:fs';
import { network } from 'hardhat';
import { parseEther, keccak256, encodeAbiParameters } from 'viem';
import { ZamaSDK } from '@zama-fhe/sdk';
import { bscTestnet as bscTestnetFhe } from '@zama-fhe/sdk/chains';
import { createConfig } from '@zama-fhe/sdk/viem';
import { node } from '@zama-fhe/sdk/node';
const CUSDC='0xbD875FBC6048461f703691793049Da082CeF9e78' as const;
const USDC='0xF468c93b4F9c5Fc72698d0674B7C5c61ceD124DC' as const;
const FACTORY='0x11c5fabe3f31b3549d8a90a857c90986b712f096' as const;
const GUARDIAN='0xEA3b9aeFb4B682C0b875BDeE97D08628A1a6A05e' as const;
const USD=1_000_000n;
const erc20Abi=[{type:'function',name:'mint',stateMutability:'nonpayable',inputs:[{type:'address'},{type:'uint256'}],outputs:[]},{type:'function',name:'approve',stateMutability:'nonpayable',inputs:[{type:'address'},{type:'uint256'}],outputs:[{type:'bool'}]}] as const;
const wrapperAbi=[{type:'function',name:'wrap',stateMutability:'nonpayable',inputs:[{type:'address'},{type:'uint256'}],outputs:[{type:'bytes32'}]}] as const;
const connection=await network.create(); const {viem}=connection;
const publicClient=await viem.getPublicClient();
const [owner,router]=await viem.getWalletClients();
console.log(`[LIVE] wallet connected owner=${owner.account.address}`);
console.log(`[LIVE] chain=${await publicClient.getChainId()} balance_tBNB=${Number(await publicClient.getBalance({address:owner.account.address}))/1e18}`);
const txs:Record<string,string>={}; const gas:Record<string,string>={};
async function wait(label:string,hash:`0x${string}`){const r=await publicClient.waitForTransactionReceipt({hash}); if(r.status!=='success')throw new Error(label+' reverted '+hash); txs[label]=hash; gas[label]=r.gasUsed.toString(); console.log(`[LIVE] ${label} tx=${hash} gas=${r.gasUsed}`); await new Promise(s=>setTimeout(s,2500)); return r;}
const RPC=process.env.BSC_TESTNET_RPC??'https://bsc-testnet-rpc.publicnode.com';
const sdk=new ZamaSDK(createConfig({chains:[{...bscTestnetFhe,network:RPC}],publicClient,walletClient:owner,relayers:{97:node()}} as any));
async function enc(contract:string,userAddr:string,value:bigint){const r:any=await sdk.encrypt({values:[{value,type:'euint64' as const}],contractAddress:contract,userAddress:userAddr});return{externalEuint64:r.encryptedValues[0],inputProof:r.inputProof};}
const factory:any=await viem.getContractAt('BlindGuardFactory',FACTORY);
await wait('createVault',await factory.write.createVaultWithGuardian([CUSDC,GUARDIAN],{account:owner.account}));
const mine=await factory.read.vaultsOfPage([owner.account.address,0n,1000n]);
const guard:any=await viem.getContractAt('BlindGuard',mine[mine.length-1]);
console.log(`[LIVE] vault created ${guard.address} via factory v12 ${FACTORY}`);
// policy BEFORE funding
const capG=await enc(guard.address,owner.account.address,200n*USD);
await wait('setGlobalCap200',await guard.write.setGlobalCap([capG.externalEuint64,capG.inputProof],{account:owner.account}));
const boundRouter:any=await viem.deployContract('BoundSpendRouter',[guard.address,router.account.address,router.account.address]);
console.log(`[LIVE] boundRouter ${boundRouter.address} initiator/recipient bound`);
const capTx=await enc(guard.address,owner.account.address,50n*USD);
const capP=await enc(guard.address,owner.account.address,120n*USD);
const expiry=BigInt(Math.floor(Date.now()/1000)+7*86400);
await wait('setPolicy50_120',await guard.write.setPolicyWithPeriod([boundRouter.address,capTx.externalEuint64,capTx.inputProof,capP.externalEuint64,capP.inputProof,expiry,86400n],{account:owner.account}));
await wait('setBoundPolicy',await guard.write.setBoundPolicy([boundRouter.address,router.account.address,router.account.address],{account:owner.account}));
console.log('[LIVE] encrypted policy set BEFORE funding: $50/tx $120/period, values encrypted');
// fund
await wait('mintUSDCMock',await owner.writeContract({address:USDC,abi:erc20Abi,functionName:'mint',args:[owner.account.address,1000n*USD]}));
await wait('approveWrapper',await owner.writeContract({address:USDC,abi:erc20Abi,functionName:'approve',args:[CUSDC,1000n*USD]}));
await wait('wrapIntoVault1000',await owner.writeContract({address:CUSDC,abi:wrapperAbi,functionName:'wrap',args:[guard.address,1000n*USD]}));
console.log('[LIVE] funded vault with 1000 cUSDCMock (ERC-7984 shield)');
await wait('fundRouterGas',await owner.sendTransaction({to:router.account.address,value:parseEther('0.001')}));
let nonce=0n;
async function spend(label:string,amount:bigint){
 const e=await enc(guard.address,boundRouter.address,amount);
 await wait(label,await boundRouter.write.execute([e.externalEuint64,e.inputProof,BigInt(Math.floor(Date.now()/1000)+3600),nonce],{account:router.account}));
 nonce+=1n;
 await sdk.permits.grantPermit([guard.address]);
 const handles=[await guard.read.lastResult([boundRouter.address]),await guard.read.lastTransferred([boundRouter.address])];
 const vals:any=await sdk.decryption.decryptValues(handles.map((h:string)=>({encryptedValue:h as any,contractAddress:guard.address})));
 const ok=Boolean(vals[handles[0]]); const moved=BigInt(vals[handles[1]]??0);
 console.log(`[LIVE] ${label} decrypted-by-owner result=${ok} moved=$${Number(moved)/1e6}`);
 return{ok,moved};
}
const legit=await spend('legitSpend40',40n*USD);
const drain=await spend('butterDrain900',900n*USD);
if(!legit.ok||legit.moved!==40n*USD)throw new Error('legit failed');
if(drain.ok||drain.moved!==0n)throw new Error('drain not blocked');
await wait('freezeRouter',await guard.write.freeze([boundRouter.address],{account:owner.account}));
console.log('[LIVE] panic freeze ON');
const frozen=await spend('frozenSpend10',10n*USD);
if(frozen.ok||frozen.moved!==0n)throw new Error('frozen not blocked');
// auditor scoped, no balance
await wait('grantAuditorScoped',await guard.write.grantAuditorScoped([GUARDIAN,boundRouter.address,expiry,false],{account:owner.account}));
console.log('[LIVE] auditor granted read-only caps/spent, NO balance, 7d expiry');
// timelock + queue unfreeze sensitive action (kind 3)
await wait('enableTimelock3600',await guard.write.enableTimelock([3600n],{account:owner.account}));
const zero='0x0000000000000000000000000000000000000000' as const;
const actionHash=keccak256(encodeAbiParameters([{type:'uint8'},{type:'address'},{type:'address'},{type:'address'},{type:'uint256'},{type:'bool'}],[3,boundRouter.address,zero,zero,0n,false]));
await wait('queueUnfreezeSensitive',await guard.write.queueSensitiveAction([actionHash],{account:owner.account}));
const qCapTx=await enc(guard.address,owner.account.address,50n*USD);
const qCapP=await enc(guard.address,owner.account.address,120n*USD);
await wait('queueSetPolicyTimelock',await guard.write.queueSetPolicy([boundRouter.address,qCapTx.externalEuint64,qCapTx.inputProof,qCapP.externalEuint64,qCapP.inputProof,expiry],{account:owner.account}));
console.log('[LIVE] timelock 3600s ON; unfreeze + policy change QUEUED, cannot execute early');
const out={network:'BNB Smart Chain Testnet',chainId:97,runAt:new Date().toISOString(),factory:FACTORY,vault:guard.address,boundRouter:boundRouter.address,owner:owner.account.address,router:router.account.address,auditor:GUARDIAN,token:CUSDC,txs,gas,results:{legit40:'settled $40',drain900:'blocked $0',frozen10:'blocked $0',auditor:'scoped no-balance',timelock:'3600s queued unfreeze+policy'},explorer:`https://testnet.bscscan.com/address/${guard.address}`};
writeFileSync(new URL('../../evidence/live-v12-run.json',import.meta.url),JSON.stringify(out,null,2));
console.log('[LIVE] DONE '+JSON.stringify(out));
process.exit(0);
