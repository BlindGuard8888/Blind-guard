import { readFileSync, writeFileSync } from 'node:fs';
import { createPublicClient, createWalletClient, defineChain, http, encodeFunctionData, parseEventLogs } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { ZamaSDK } from '@zama-fhe/sdk';
import { bscTestnet as bscTestnetFhe } from '@zama-fhe/sdk/chains';
import { createConfig } from '@zama-fhe/sdk/viem';
import { node } from '@zama-fhe/sdk/node';
const CUSDC='0xbD875FBC6048461f703691793049Da082CeF9e78';
const USDC='0xF468c93b4F9c5Fc72698d0674B7C5c61ceD124DC';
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
const art=(n)=>JSON.parse(readFileSync(new URL(`../../contracts/artifacts/contracts/${n}.sol/${n}.json`,import.meta.url),'utf8'));
const abi=art('BlindGuard').abi, factoryAbi=art('BlindGuardFactory').abi, routerAbi=art('BoundSpendRouter').abi, msAbi=art('OwnerMultisig').abi;
const erc20Abi=[{type:'function',name:'mint',stateMutability:'nonpayable',inputs:[{type:'address'},{type:'uint256'}],outputs:[]},{type:'function',name:'approve',stateMutability:'nonpayable',inputs:[{type:'address'},{type:'uint256'}],outputs:[{type:'bool'}]}];
const wrapperAbi=[{type:'function',name:'wrap',stateMutability:'nonpayable',inputs:[{type:'address'},{type:'uint256'}],outputs:[{type:'bytes32'}]}];
const results=[];
let GUARD, FACTORY, ROUTER, MULTISIG;
async function tx(label,wallet,address,abi_,functionName,args){
  const hash=await wallet.writeContract({address,abi:abi_,functionName,args,account:wallet.account,chain});
  const receipt=await publicClient.waitForTransactionReceipt({hash});
  results.push({label,hash,status:receipt.status,gasUsed:receipt.gasUsed.toString(),at:new Date().toISOString()});
  console.log(`${label}: ${hash} ${receipt.status} gas=${receipt.gasUsed}`);
  if(receipt.status!=='success') throw new Error(label+' reverted');
  return receipt;
}
async function deploy(label,wallet,name,args){
  const a=art(name);
  const hash=await wallet.deployContract({abi:a.abi,bytecode:a.bytecode,args,account:wallet.account,chain});
  const receipt=await publicClient.waitForTransactionReceipt({hash});
  if(receipt.status!=='success') throw new Error(label+' reverted');
  results.push({label,hash,address:receipt.contractAddress,gasUsed:receipt.gasUsed.toString(),at:new Date().toISOString()});
  console.log(`${label}: ${receipt.contractAddress} gas=${receipt.gasUsed}`);
  return receipt.contractAddress;
}
const enc=(sdk,userAddress,values)=>sdk.encrypt({values:values.map(value=>({value,type:'euint64'})),contractAddress:GUARD,userAddress});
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
try{
  FACTORY=await deploy('deployBlindGuardFactoryV10',ownerWallet,'BlindGuardFactory',[]);
  const rc=await tx('createVaultWithGuardian',ownerWallet,FACTORY,factoryAbi,'createVaultWithGuardian',[CUSDC,GUARDIAN]);
  const logs=parseEventLogs({abi:factoryAbi,logs:rc.logs,eventName:'VaultCreated'});
  GUARD=logs[0].args.vault; results[results.length-1].address=GUARD;
  console.log('vault',GUARD);
  await tx('mintUSDCMock1000',ownerWallet,USDC,erc20Abi,'mint',[owner.address,1000n*USD]);
  await tx('approveWrapper',ownerWallet,USDC,erc20Abi,'approve',[CUSDC,1000n*USD]);
  await tx('wrapIntoVault1000',ownerWallet,CUSDC,wrapperAbi,'wrap',[GUARD,1000n*USD]);
  ROUTER=await deploy('deployBoundSpendRouter',ownerWallet,'BoundSpendRouter',[GUARD,router.address,router.address]);
  MULTISIG=await deploy('deployOwnerMultisigSample',ownerWallet,'OwnerMultisig',[[owner.address,router.address,GUARDIAN],2n]);
  { const {encryptedValues,inputProof}=await enc(ownerSdk,owner.address,[200n*USD]);
    await tx('setGlobalCap200',ownerWallet,GUARD,abi,'setGlobalCap',[encryptedValues[0],inputProof]); }
  { const {encryptedValues,inputProof}=await enc(ownerSdk,owner.address,[50n*USD,120n*USD]);
    const expiry=BigInt(Math.floor(Date.now()/1000)+30*86400);
    await tx('setPolicyWithPeriod cap50/period120/1day',ownerWallet,GUARD,abi,'setPolicyWithPeriod',[ROUTER,encryptedValues[0],inputProof,encryptedValues[1],inputProof,expiry,86400n]); }
  await tx('setBoundPolicy',ownerWallet,GUARD,abi,'setBoundPolicy',[ROUTER,router.address,router.address]);
  await spend('legitBoundSpend40',40,true);
  await spend('butterDrain900Bound',900,false);
  // v10: enable timelock, longer cooldown (1h), prove queue paths live, then cancel.
  await tx('enableTimelock3600',ownerWallet,GUARD,abi,'enableTimelock',[3600n]);
  await tx('setProbeCooldown3600',ownerWallet,GUARD,abi,'setProbeCooldown',[3600n]);
  { const {encryptedValues,inputProof}=await enc(ownerSdk,owner.address,[10n*USD]);
    await tx('queueWithdraw10',ownerWallet,GUARD,abi,'queueWithdraw',[encryptedValues[0],inputProof]); }
  { const {encryptedValues,inputProof}=await enc(ownerSdk,owner.address,[50n*USD,120n*USD]);
    const expiry=BigInt(Math.floor(Date.now()/1000)+30*86400);
    await tx('queueSetPolicy',ownerWallet,GUARD,abi,'queueSetPolicy',[ROUTER,encryptedValues[0],inputProof,encryptedValues[1],inputProof,expiry]); }
  const pEta=await publicClient.readContract({address:GUARD,abi,functionName:'pendingPolicyEta',args:[ROUTER]});
  const wEta=await publicClient.readContract({address:GUARD,abi,functionName:'pendingWithdrawEta'});
  console.log('pendingPolicyEta',pEta.toString(),'pendingWithdrawEta',wEta.toString());
  if(pEta===0n||wEta===0n) throw new Error('queued etas not set');
  await tx('cancelQueuedActions',ownerWallet,GUARD,abi,'cancelQueuedActions',[ROUTER]);
  // Ownership -> 2-of-3 multisig sample (accept + guardian re-set via multisig).
  await tx('transferOwnershipToMultisig',ownerWallet,GUARD,abi,'transferOwnership',[MULTISIG]);
  const acceptData=encodeFunctionData({abi,functionName:'acceptOwnership',args:[]});
  await tx('multisigSubmitAccept',ownerWallet,MULTISIG,msAbi,'submit',[GUARD,0n,acceptData]);
  await tx('multisigConfirmAccept',routerWallet,MULTISIG,msAbi,'confirm',[0n]);
  await tx('multisigExecuteAccept',routerWallet,MULTISIG,msAbi,'execute',[0n]);
  const guardianData=encodeFunctionData({abi,functionName:'setGuardian',args:[GUARDIAN]});
  await tx('multisigSubmitSetGuardian',ownerWallet,MULTISIG,msAbi,'submit',[GUARD,0n,guardianData]);
  await tx('multisigConfirmSetGuardian',routerWallet,MULTISIG,msAbi,'confirm',[1n]);
  await tx('multisigExecuteSetGuardian',routerWallet,MULTISIG,msAbi,'execute',[1n]);
  const [ownerNow,guardianNow,pendingOwner,timelock,cooldown,pEta2,wEta2]=await Promise.all([
    publicClient.readContract({address:GUARD,abi,functionName:'owner'}),
    publicClient.readContract({address:GUARD,abi,functionName:'guardian'}),
    publicClient.readContract({address:GUARD,abi,functionName:'pendingOwner'}),
    publicClient.readContract({address:GUARD,abi,functionName:'timelockDelay'}),
    publicClient.readContract({address:GUARD,abi,functionName:'probeCooldown'}),
    publicClient.readContract({address:GUARD,abi,functionName:'pendingPolicyEta',args:[ROUTER]}),
    publicClient.readContract({address:GUARD,abi,functionName:'pendingWithdrawEta'}),
  ]);
  console.log('owner',ownerNow,'guardian',guardianNow,'pendingOwner',pendingOwner,'timelock',timelock.toString(),'cooldown',cooldown.toString(),'pendingEtas',pEta2.toString(),wEta2.toString());
  if(ownerNow.toLowerCase()!==MULTISIG.toLowerCase()) throw new Error('owner not multisig');
  if(guardianNow.toLowerCase()!==GUARDIAN.toLowerCase()) throw new Error('guardian not reset');
  const deployment={network:'BNB Smart Chain Testnet',chainId:97,version:'v10 + factory + bound router + timelock(setPolicy/withdraw)/cooldown7d/rotate/multisig',blindGuard:GUARD,factory:FACTORY,boundRouter:ROUTER,multisig:MULTISIG,timelockDelay:Number(timelock),probeCooldown:Number(cooldown),guardian:guardianNow,token:CUSDC,underlying:USDC,owner:ownerNow,deployer:owner.address,initiatorRecipient:router.address,explorer:`https://testnet.bscscan.com/address/${GUARD}`,factoryExplorer:`https://testnet.bscscan.com/address/${FACTORY}`,smokeResults:results,smoke:{legitBoundSpend40:'pass, 40 cUSDCMock settled to recipient',butterDrain900Bound:'blocked, 0 moved',queueWithdrawAndPolicy:'queued live with etas, then cancelled',ownership:'transferred to OwnerMultisig 2-of-3, guardian re-set via multisig'},deployedAt:new Date().toISOString()};
  writeFileSync(new URL('../../contracts/deployment-v10.json',import.meta.url),JSON.stringify(deployment,null,2));
  console.log(JSON.stringify(deployment,null,2));
  process.exit(0);
}catch(e){ console.error('DEPLOY-SMOKE FAILED',e); process.exit(1); }
