import { readFileSync, writeFileSync } from 'node:fs';
import { createPublicClient, createWalletClient, defineChain, http } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { ZamaSDK } from '@zama-fhe/sdk';
import { bscTestnet as bscTestnetFhe } from '@zama-fhe/sdk/chains';
import { createConfig } from '@zama-fhe/sdk/viem';
import { node } from '@zama-fhe/sdk/node';

const CUSDC='0xbD875FBC6048461f703691793049Da082CeF9e78';
const USDC='0xF468c93b4F9c5Fc72698d0674B7C5c61ceD124DC';
const FACTORY='0xcb2cab24084d609e75941965e3067ea7658bcc2b';
const GUARD='0x4ea1DF14D16164dDdD69Ec158e812125A4f36aBA';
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
const results=[
 {label:'deployBlindGuardFactory',hash:null,address:FACTORY,note:'deployed via hardhat run 2026-12-27'},
 {label:'createVault',hash:'0xa51c9d3696069a3702c152a446fc699fa721aa37f6024715e206874acd372178',address:GUARD},
 {label:'wrapIntoVault1000',hash:'0x4912cfa6dc47ff6c57ce9a625b93762a52fb35746e25832da1bb62bfd6ceadf1'},
];
async function tx(label,wallet,functionName,args){
  const hash=await wallet.writeContract({address:GUARD,abi,functionName,args,account:wallet.account,chain});
  const receipt=await publicClient.waitForTransactionReceipt({hash});
  results.push({label,hash,status:receipt.status,gasUsed:receipt.gasUsed.toString(),at:new Date().toISOString()});
  console.log(`${label}: ${hash} ${receipt.status} gas=${receipt.gasUsed}`);
  if(receipt.status!=='success') throw new Error(label+' reverted');
}
async function enc(sdk,account,values){
  return sdk.encrypt({values:values.map(value=>({value,type:'euint64'})),contractAddress:GUARD,userAddress:account.address});
}
let permit=false;
async function outcome(){
  const [r,t,s]=await Promise.all(['lastResult','lastTransferred','spent'].map(functionName=>publicClient.readContract({address:GUARD,abi,functionName,args:[router.address]})));
  if(!permit){await ownerSdk.permits.grantPermit([GUARD,CUSDC]);permit=true;}
  const v=await ownerSdk.decryption.decryptValues([r,t,s].map(encryptedValue=>({encryptedValue,contractAddress:GUARD})));
  return {pass:Boolean(v[r]),transferredUSD:Number(BigInt(v[t]??0))/1e6,spentUSD:Number(BigInt(v[s]??0))/1e6};
}
async function spend(label,dollars,expectPass){
  const {encryptedValues,inputProof}=await enc(routerSdk,router,[BigInt(dollars)*USD]);
  await tx(label,routerWallet,'requestSpend',[encryptedValues[0],inputProof]);
  const o=await outcome(); o.expectPass=expectPass;
  o.verdict=o.pass===expectPass&&(expectPass?o.transferredUSD===dollars:o.transferredUSD===0)?'PASS':'FAIL';
  results[results.length-1].outcome=o;
  console.log(`  -> pass=${o.pass} transferred=$${o.transferredUSD} spent=$${o.spentUSD} verdict=${o.verdict}`);
  if(o.verdict==='FAIL') throw new Error(label+' mismatch');
}
{
  const {encryptedValues,inputProof}=await enc(ownerSdk,owner,[50n*USD,120n*USD]);
  const expiry=BigInt(Math.floor(Date.now()/1000)+7*86400);
  await tx('setPolicyWithPeriod cap50/period120/1day',ownerWallet,'setPolicyWithPeriod',[router.address,encryptedValues[0],inputProof,encryptedValues[1],inputProof,expiry,86400n]);
}
{
  const {encryptedValues,inputProof}=await enc(ownerSdk,owner,[200n*USD]);
  await tx('setGlobalCap200',ownerWallet,'setGlobalCap',[encryptedValues[0],inputProof]);
}
await spend('legitSpend40',40,true);
await spend('butterDrain900',900,false);
const deployment={network:'BNB Smart Chain Testnet',chainId:97,version:'v7 + factory (global cap, period reset, ownership transfer, guardian)',blindGuard:GUARD,factory:FACTORY,token:CUSDC,underlying:USDC,owner:owner.address,demoRouter:router.address,explorer:`https://testnet.bscscan.com/address/${GUARD}`,factoryExplorer:`https://testnet.bscscan.com/address/${FACTORY}`,smokeResults:results,smoke:{legitSpend40:'pass, 40 cUSDCMock settled',butterDrain900:'blocked, 0 moved'},deployedAt:new Date().toISOString()};
writeFileSync(new URL('../../contracts/deployment-v7.json',import.meta.url),JSON.stringify(deployment,null,2));
console.log(JSON.stringify(deployment,null,2));
