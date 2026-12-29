import { readFileSync, writeFileSync } from 'node:fs';
import { createPublicClient, createWalletClient, defineChain, http } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { ZamaSDK } from '@zama-fhe/sdk';
import { bscTestnet as bscTestnetFhe } from '@zama-fhe/sdk/chains';
import { createConfig } from '@zama-fhe/sdk/viem';
import { node } from '@zama-fhe/sdk/node';
const CUSDC='0xbD875FBC6048461f703691793049Da082CeF9e78';
const USDC='0xF468c93b4F9c5Fc72698d0674B7C5c61ceD124DC';
const FACTORY='0xe47b718c5fb3c2ff174491f6d62773b498682fed';
const GUARD='0x7881b4c1545e18791e549AF2f2b37Fa714C8d9B0';
let ROUTER; let MULTISIG;
const GUARDIAN='0xe661ee7219873b886890aF68745496FcF7e6a16c';
const RPC='https://bsc-testnet-rpc.publicnode.com';
const USD=1_000_000n;
const owner=privateKeyToAccount(process.env.DEPLOYER_PRIVATE_KEY);
const router=privateKeyToAccount(process.env.ALICE_PRIVATE_KEY);
const chain=defineChain({id:97,name:'BNB Smart Chain Testnet',nativeCurrency:{name:'tBNB',symbol:'tBNB',decimals:18},rpcUrls:{default:{http:[RPC]}}});
const publicClient=createPublicClient({chain,transport:http(RPC)});
const ownerWallet=createWalletClient({account:owner,chain,transport:http(RPC)});
const routerWallet=createWalletClient({account:router,chain,transport:http(RPC)});
const makeSdk=(w)=>new ZamaSDK(createConfig({chains:[{...bscTestnetFhe,network:RPC}],publicClient,walletClient:w,relayers:{97:node()}}));
const ownerSdk=makeSdk(ownerWallet), routerSdk=makeSdk(routerWallet);
const abi=JSON.parse(readFileSync(new URL('../../contracts/artifacts/contracts/BlindGuard.sol/BlindGuard.json',import.meta.url),'utf8')).abi;
const routerAbi=JSON.parse(readFileSync(new URL('../../contracts/artifacts/contracts/BoundSpendRouter.sol/BoundSpendRouter.json',import.meta.url),'utf8')).abi;
const results=[
 {label:'deployBlindGuardFactoryV9',address:FACTORY},
 {label:'createVaultWithGuardian',hash:'0xabc10a21430db97658e0d37e82d97f7e2a0509e3ceffa8e7ad6aa97eb0f1ac01',address:GUARD},
 {label:'wrapIntoVault1000',hash:'0x797a2cb5a2cd61464d8e6402a11e0945681e8f413224c1342900201c714bc104'},
];
async function tx(label,wallet,address,abi_,functionName,args){
  const hash=await wallet.writeContract({address,abi:abi_,functionName,args,account:wallet.account,chain});
  const receipt=await publicClient.waitForTransactionReceipt({hash});
  results.push({label,hash,status:receipt.status,gasUsed:receipt.gasUsed.toString(),at:new Date().toISOString()});
  console.log(`${label}: ${hash} ${receipt.status} gas=${receipt.gasUsed}`);
  if(receipt.status!=='success') throw new Error(label+' reverted');
}
async function enc(sdk,userAddress,values){
  return sdk.encrypt({values:values.map(value=>({value,type:'euint64'})),contractAddress:GUARD,userAddress});
}
let permit=false;
async function outcome(){
  const [r,t,s]=await Promise.all(['lastResult','lastTransferred','spent'].map(functionName=>publicClient.readContract({address:GUARD,abi,functionName,args:[ROUTER]})));
  if(!permit){await ownerSdk.permits.grantPermit([GUARD,CUSDC]);permit=true;}
  const v=await ownerSdk.decryption.decryptValues([r,t,s].map(encryptedValue=>({encryptedValue,contractAddress:GUARD})));
  return {pass:Boolean(v[r]),transferredUSD:Number(BigInt(v[t]??0))/1e6,spentUSD:Number(BigInt(v[s]??0))/1e6};
}
let nonce=0n;
async function spend(label,dollars,expectPass){
  const {encryptedValues,inputProof}=await enc(routerSdk,ROUTER,[BigInt(dollars)*USD]);
  await tx(label,routerWallet,ROUTER,routerAbi,'execute',[encryptedValues[0],inputProof,BigInt(Math.floor(Date.now()/1000)+3600),nonce]);
  nonce+=1n;
  const o=await outcome(); o.expectPass=expectPass;
  o.verdict=o.pass===expectPass&&(expectPass?o.transferredUSD===dollars:o.transferredUSD===0)?'PASS':'FAIL';
  results[results.length-1].outcome=o;
  console.log(`  -> pass=${o.pass} transferred=$${o.transferredUSD} spent=$${o.spentUSD} verdict=${o.verdict}`);
  if(o.verdict==='FAIL') throw new Error(label+' mismatch');
}
{
  const art=JSON.parse(readFileSync(new URL('../../contracts/artifacts/contracts/BoundSpendRouter.sol/BoundSpendRouter.json',import.meta.url),'utf8'));
  const hash=await ownerWallet.deployContract({abi:art.abi,bytecode:art.bytecode,args:[GUARD,router.address,router.address],account:owner,chain});
  const rc=await publicClient.waitForTransactionReceipt({hash}); ROUTER=rc.contractAddress;
  results.push({label:'deployBoundSpendRouter',hash,address:ROUTER}); console.log('router',ROUTER);
  const ms=JSON.parse(readFileSync(new URL('../../contracts/artifacts/contracts/OwnerMultisig.sol/OwnerMultisig.json',import.meta.url),'utf8'));
  const mh=await ownerWallet.deployContract({abi:ms.abi,bytecode:ms.bytecode,args:[[owner.address,router.address,GUARDIAN],2n],account:owner,chain});
  const mrc=await publicClient.waitForTransactionReceipt({hash:mh}); MULTISIG=mrc.contractAddress;
  results.push({label:'deployOwnerMultisigSample',hash:mh,address:MULTISIG}); console.log('multisig',MULTISIG);
  const fh=await ownerWallet.sendTransaction({to:router.address,value:5000000000000000n,account:owner,chain});
  await publicClient.waitForTransactionReceipt({hash:fh});
}
{
  const {encryptedValues,inputProof}=await enc(ownerSdk,owner.address,[200n*USD]);
  await tx('setGlobalCap200',ownerWallet,GUARD,abi,'setGlobalCap',[encryptedValues[0],inputProof]);
}
{
  const {encryptedValues,inputProof}=await enc(ownerSdk,owner.address,[50n*USD,120n*USD]);
  const expiry=BigInt(Math.floor(Date.now()/1000)+7*86400);
  await tx('setPolicyWithPeriod cap50/period120/1day',ownerWallet,GUARD,abi,'setPolicyWithPeriod',[ROUTER,encryptedValues[0],inputProof,encryptedValues[1],inputProof,expiry,86400n]);
}
await tx('setBoundPolicy',ownerWallet,GUARD,abi,'setBoundPolicy',[ROUTER,router.address,router.address]);
await spend('legitBoundSpend40',40,true);
await spend('butterDrain900Bound',900,false);
await tx('enableTimelock3600',ownerWallet,GUARD,abi,'enableTimelock',[3600n]);
await tx('setProbeCooldown60',ownerWallet,GUARD,abi,'setProbeCooldown',[60n]);
const deployment={network:'BNB Smart Chain Testnet',chainId:97,version:'v9 + factory + bound router + timelock/cooldown/rotate/multisig sample',blindGuard:GUARD,factory:FACTORY,boundRouter:ROUTER,multisig:MULTISIG,timelockDelay:3600,probeCooldown:60,guardian:GUARDIAN,token:CUSDC,underlying:USDC,owner:owner.address,initiatorRecipient:router.address,explorer:`https://testnet.bscscan.com/address/${GUARD}`,factoryExplorer:`https://testnet.bscscan.com/address/${FACTORY}`,smokeResults:results,smoke:{legitBoundSpend40:'pass, 40 cUSDCMock settled to recipient',butterDrain900Bound:'blocked, 0 moved'},deployedAt:new Date().toISOString()};
writeFileSync(new URL('../../contracts/deployment-v9.json',import.meta.url),JSON.stringify(deployment,null,2));
console.log(JSON.stringify(deployment,null,2));
