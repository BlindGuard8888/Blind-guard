
import { writeFileSync } from 'node:fs';
import { network } from 'hardhat';
import { keccak256, encodeAbiParameters } from 'viem';
import { ZamaSDK } from '@zama-fhe/sdk';
import { bscTestnet as bscTestnetFhe } from '@zama-fhe/sdk/chains';
import { createConfig } from '@zama-fhe/sdk/viem';
import { node } from '@zama-fhe/sdk/node';
const VAULT='0x5a92ffdd073296E3afd0fDf8Ae891DaE3bAfb87d' as const;
const ROUTER='0x744be044f2f37c4d3c39e0b3739d85615d6551dd' as const;
const GUARDIAN='0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC' as const; // fresh auditor-only address, not guardian
const USD=1_000_000n;
const connection=await network.create(); const {viem}=connection;
const publicClient=await viem.getPublicClient();
const [owner]=await viem.getWalletClients();
const guard:any=await viem.getContractAt('BlindGuard',VAULT);
console.log('[LIVE2] owner',owner.account.address,'timelock',(await guard.read.timelockDelay()).toString());
const txs:Record<string,string>={};
async function wait(label:string,hash:`0x${string}`){const r=await publicClient.waitForTransactionReceipt({hash});if(r.status!=='success')throw new Error(label);txs[label]=hash;console.log(`[LIVE2] ${label} ${hash} gas=${r.gasUsed}`);await new Promise(s=>setTimeout(s,2500));}
const expiry=BigInt(Math.floor(Date.now()/1000)+7*86400);
await wait('grantAuditorScoped',await guard.write.grantAuditorScoped([GUARDIAN,ROUTER,expiry,false],{account:owner.account}));
await wait('enableTimelock3600',await guard.write.enableTimelock([3600n],{account:owner.account}));
const zero='0x0000000000000000000000000000000000000000' as const;
const actionHash=keccak256(encodeAbiParameters([{type:'uint8'},{type:'address'},{type:'address'},{type:'address'},{type:'uint256'},{type:'bool'}],[3,ROUTER,zero,zero,0n,false]));
await wait('queueUnfreezeSensitive',await guard.write.queueSensitiveAction([actionHash],{account:owner.account}));
const RPC=process.env.BSC_TESTNET_RPC??'https://bsc-testnet-rpc.publicnode.com';
const sdk=new ZamaSDK(createConfig({chains:[{...bscTestnetFhe,network:RPC}],publicClient,walletClient:owner,relayers:{97:node()}} as any));
async function enc(v:bigint){const r:any=await sdk.encrypt({values:[{value:v,type:'euint64' as const}],contractAddress:VAULT,userAddress:owner.account.address});return{externalEuint64:r.encryptedValues[0],inputProof:r.inputProof};}
const a=await enc(50n*USD),b=await enc(120n*USD);
await wait('queueSetPolicyTimelock',await guard.write.queueSetPolicy([ROUTER,a.externalEuint64,a.inputProof,b.externalEuint64,b.inputProof,expiry],{account:owner.account}));
console.log('[LIVE2] timelockDelay now',(await guard.read.timelockDelay()).toString(),'pendingPolicyEta',(await guard.read.pendingPolicyEta([ROUTER])).toString());
writeFileSync(new URL('../../evidence/live-v12-run2.json',import.meta.url),JSON.stringify({vault:VAULT,boundRouter:ROUTER,txs},null,2));
process.exit(0);
