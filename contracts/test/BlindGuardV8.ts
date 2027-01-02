import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { network } from 'hardhat';
const USD = 1_000_000n;
const ZERO = '0x0000000000000000000000000000000000000000';
const DAY = 86400;
void describe('BlindGuard v8 hardening, v11 semantics', async function () {
  const connection = await network.create();
  const { fhevm, viem } = connection;
  const [owner, routerEoa, attacker, recipient, guardian, auditor, initiator] = await viem.getWalletClients();
  const publicClient: any = await viem.getPublicClient();
  async function enc(contract:any,user:any,value:bigint){return fhevm.helpers.encryptUint64({value,contractAddress:contract.address,userAddress:user.account.address});}
  async function dec64(contract:any,handle:any,user:any){return fhevm.helpers.decryptUint64({euint64:handle,contractAddress:contract.address,userAddress:user.account.address});}
  async function now(){return Number((await publicClient.getBlock()).timestamp);}
  async function setup(requireCap=false, guardianAddr=ZERO){
    const token:any=await viem.deployContract('MockERC7984');
    const guard:any=await viem.deployContract('BlindGuard',[token.address,ZERO,guardianAddr,requireCap]);
    const dep=await enc(token,owner,1000n*USD);
    await token.write.mint([guard.address,dep.externalEuint64,dep.inputProof],{account:owner.account});
    return {token,guard};
  }
  async function policy(guard:any,spender:any,capTx=50n*USD,capPeriod=120n*USD){
    const a=await enc(guard,owner,capTx),b=await enc(guard,owner,capPeriod);
    await guard.write.setPolicy([spender,a.externalEuint64,a.inputProof,b.externalEuint64,b.inputProof,BigInt((await now())+DAY)],{account:owner.account});
  }
  async function spend(guard:any,who:any,amount:bigint){
    const e=await enc(guard,who,amount);
    await guard.write.requestSpend([e.externalEuint64,e.inputProof],{account:who.account});
    return fhevm.helpers.decryptBool({ebool:await guard.read.lastResult([who.account.address]),contractAddress:guard.address,userAddress:owner.account.address});
  }
  async function bal(token:any,who:any){return dec64(token,await token.read.confidentialBalanceOf([who.account.address]),who);}
  async function decBool(contract:any,handle:any,user:any){return fhevm.helpers.decryptBool({ebool:handle,contractAddress:contract.address,userAddress:user.account.address});}
  function assertAbiAbsent(contract:any,names:string[]){for(const n of names)assert.equal(contract.abi.some((e:any)=>e.name===n),false,`${n} must not exist in v11 ABI`);}

  void it('bound router: initiator/recipient/deadline/nonce enforced, legacy bypass reverts, stranger cannot pull', async function(){
    const {token,guard}=await setup();
    const router:any=await viem.deployContract('BoundSpendRouter',[guard.address,initiator.account.address,recipient.account.address]);
    await policy(guard,router.address);
    await guard.write.setBoundPolicy([router.address,initiator.account.address,recipient.account.address],{account:owner.account});
    // legacy direct spend by router address impossible (contract), bound mismatch via guard directly:
    const e0=await enc(guard,routerEoa,10n*USD);
    await assert.rejects(guard.write.requestSpendBound([e0.externalEuint64,e0.inputProof,attacker.account.address,recipient.account.address,BigInt((await now())+3600),0n],{account:routerEoa.account}));
    // stranger through router
    const e1=await fhevm.helpers.encryptUint64({value:40n*USD,contractAddress:guard.address,userAddress:router.address});
    await assert.rejects(router.write.execute([e1.externalEuint64,e1.inputProof,BigInt((await now())+3600),0n],{account:attacker.account}));
    // wrong nonce / deadline
    const e2=await fhevm.helpers.encryptUint64({value:40n*USD,contractAddress:guard.address,userAddress:router.address});
    await assert.rejects(router.write.execute([e2.externalEuint64,e2.inputProof,BigInt((await now())+3600),5n],{account:initiator.account}));
    await assert.rejects(router.write.execute([e2.externalEuint64,e2.inputProof,BigInt((await now())-1),0n],{account:initiator.account}));
    // legit bound spend settles to recipient, not router/initiator
    await router.write.execute([e2.externalEuint64,e2.inputProof,BigInt((await now())+3600),0n],{account:initiator.account});
    assert.equal(await bal(token,recipient),40n*USD);
    // replay nonce 0 reverts
    const e3=await fhevm.helpers.encryptUint64({value:10n*USD,contractAddress:guard.address,userAddress:router.address});
    await assert.rejects(router.write.execute([e3.externalEuint64,e3.inputProof,BigInt((await now())+3600),0n],{account:initiator.account}));
    // drain 900 blocked by caps, nonce still consumed
    const e4=await fhevm.helpers.encryptUint64({value:900n*USD,contractAddress:guard.address,userAddress:router.address});
    await router.write.execute([e4.externalEuint64,e4.inputProof,BigInt((await now())+3600),1n],{account:initiator.account});
    assert.equal(await bal(token,recipient),40n*USD);
  });

  void it('updateCaps preserves spent; tightening does not re-arm budget', async function(){
    const {guard}=await setup();
    await policy(guard,routerEoa.account.address);
    assert.equal(await spend(guard,routerEoa,40n*USD),true);
    const a=await enc(guard,owner,50n*USD),b=await enc(guard,owner,50n*USD);
    await guard.write.updateCaps([routerEoa.account.address,a.externalEuint64,a.inputProof,b.externalEuint64,b.inputProof],{account:owner.account});
    assert.equal(await dec64(guard,(await guard.read.policyCapHandles([routerEoa.account.address]))[2],owner),40n*USD);
    assert.equal(await spend(guard,routerEoa,20n*USD),false); // only 10 headroom
    assert.equal(await spend(guard,routerEoa,10n*USD),true);
  });

  void it('global cap required + guardian preset at construction (v11: no guardian getter, proven by freeze power); period min 1h', async function(){
    const {guard}=await setup(true,guardian.account.address);
    assertAbiAbsent(guard,['guardian','frozenAll','pendingOwner']);
    await guard.write.freezeAll({account:guardian.account}); // preset guardian can freeze
    assert.equal(await decBool(guard,(await guard.read.globalHandles())[3],owner),true);
    await guard.write.unfreezeAll({account:owner.account});
    await assert.rejects(policy(guard,routerEoa.account.address));
    const g=await enc(guard,owner,200n*USD);
    await guard.write.setGlobalCap([g.externalEuint64,g.inputProof],{account:owner.account});
    await policy(guard,routerEoa.account.address);
    const a=await enc(guard,owner,50n*USD),b=await enc(guard,owner,60n*USD);
    await assert.rejects(guard.write.setPolicyWithPeriod([attacker.account.address,a.externalEuint64,a.inputProof,b.externalEuint64,b.inputProof,BigInt((await now())+DAY),60n],{account:owner.account}));
  });

  void it('guardian freeze only active spender; owner pre-freeze still works; frozen spend settles 0/false (v11)', async function(){
    const {token,guard}=await setup(false,guardian.account.address);
    await assert.rejects(guard.write.freeze([routerEoa.account.address],{account:guardian.account}));
    await guard.write.freeze([attacker.account.address],{account:owner.account}); // owner pre-emptive
    await policy(guard,routerEoa.account.address);
    await guard.write.freeze([routerEoa.account.address],{account:guardian.account});
    assert.equal(await decBool(guard,(await guard.read.policyStateHandles([routerEoa.account.address]))[1],owner),true);
    assert.equal(await spend(guard,routerEoa,10n*USD),false); // settles 0, no revert
    assert.equal(await bal(token,routerEoa),0n);
    assert.equal(await dec64(guard,await guard.read.lastTransferred([routerEoa.account.address]),owner),0n);
  });

  void it('auditor scoped without balance cannot decrypt vault balance, can decrypt caps (v11: no auditorIncludeBalance/auditorMeta getters)', async function(){
    const {guard}=await setup();
    assertAbiAbsent(guard,['auditorIncludeBalance','auditorMeta','auditorList','policyMeta','boundPolicy','spenders']);
    await policy(guard,routerEoa.account.address);
    await guard.write.grantAuditorScoped([auditor.account.address,routerEoa.account.address,BigInt((await now())+DAY),false],{account:owner.account});
    assert.equal(await dec64(guard,(await guard.read.policyCapHandles([routerEoa.account.address]))[1],auditor),120n*USD);
    await assert.rejects(dec64(guard,await guard.read.vaultBalance(),auditor));
    assert.equal(await spend(guard,routerEoa,40n*USD),true);
    await assert.rejects(dec64(guard,await guard.read.vaultBalance(),auditor));
  });

  void it('withdraw records lastWithdrawn actual (partial over-balance)', async function(){
    const {token,guard}=await setup();
    const w=await enc(guard,owner,2000n*USD);
    await guard.write.withdraw([w.externalEuint64,w.inputProof],{account:owner.account});
    const moved=await dec64(guard,(await guard.read.globalHandles())[2],owner);
    assert.ok(moved<=1000n*USD);
    assert.equal(await bal(token,owner),moved);
  });

  void it('factory v11: vaultsOfPage pagination + guardian creation, no VaultCreated/all-vault registry getters', async function(){
    const token:any=await viem.deployContract('MockERC7984');
    const factory:any=await viem.deployContract('BlindGuardFactory', [token.address]);
    assertAbiAbsent(factory,['VaultCreated','vaultsOf','allVaults','allVaultsPage','vaultCount','totalVaults']);
    await factory.write.createVaultWithGuardian([token.address,guardian.account.address],{account:owner.account});
    await factory.write.createVaultWithGuardian([token.address, '0x0000000000000000000000000000000000000000'],{account:owner.account});
    await factory.write.createVaultWithGuardian([token.address, '0x0000000000000000000000000000000000000000'],{account:owner.account});
    const page=await factory.read.vaultsOfPage([owner.account.address,1n,1n]);
    assert.equal(page.length,1);
    assert.equal((await factory.read.vaultsOfPage([owner.account.address,0n,2n])).length,2);
    assert.equal((await factory.read.vaultsOfPage([owner.account.address,0n,10n])).length,3);
    assert.equal((await factory.read.vaultsOfPage([owner.account.address,99n,10n])).length,0);
    assert.equal((await factory.read.vaultsOfPage([owner.account.address,0n,0n])).length,0);
    const [first]=await factory.read.vaultsOfPage([owner.account.address,0n,10n]);
    const guard:any=await viem.getContractAt('BlindGuard',first);
    // No guardian getter in v11: preset guardian proven by freeze power,
    // stranger has none, owner unfreezes.
    await assert.rejects(guard.write.freezeAll({account:attacker.account}));
    await guard.write.freezeAll({account:guardian.account});
    assert.equal(await decBool(guard,(await guard.read.globalHandles())[3],owner),true);
    await guard.write.unfreezeAll({account:owner.account});
    assert.equal(await guard.read.globalCapRequired(),true);
  });
});
