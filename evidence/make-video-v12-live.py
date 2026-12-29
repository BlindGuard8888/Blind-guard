#!/usr/bin/env python3
import os,re,subprocess,textwrap,json
from PIL import Image,ImageDraw,ImageFont
OUT=os.path.dirname(os.path.abspath(__file__)); WORK=os.path.join(OUT,"work-v12-live"); os.makedirs(WORK,exist_ok=True)
W,H=1280,720; BG,CARD,LINE=(8,11,18),(16,22,34),(38,48,70)
TXT,MUT,YEL,GRN,RED,CYN=(235,238,245),(160,170,190),(240,185,11),(74,222,128),(248,113,113),(56,189,248)
FD="/usr/share/fonts/truetype/dejavu/"
def F(n,s): return ImageFont.truetype(FD+n,s)
B,R,M="DejaVuSans-Bold.ttf","DejaVuSans.ttf","DejaVuSansMono.ttf"
VAULT="0x5a92ffdd073296E3afd0fDf8Ae891DaE3bAfb87d"
SCENES=[
("STEP 0 · THE ATTACK, LIVE","$900 drain attempt -> $0 moves",
 ["ButterSwap lesson: standing unlimited approvals,","victims signed nothing new.",
  "BlindGuard v12: encrypted caps the attacker","cannot read at rest. Zero policy numbers","are ever publicly decrypted.",
  "Everything next is a REAL transaction","on BSC testnet, chain 97."],
 "A nine hundred dollar drain attempt, and exactly zero moves. Standing unlimited approvals drained victims who signed nothing new. BlindGuard version twelve puts encrypted caps on chain that attackers cannot read at rest. Zero policy numbers are ever publicly decrypted. Everything next is a real transaction on B S C testnet, chain ninety seven."),
("STEP 1 · CONNECT + CREATE VAULT","Wallet connected · vault created live",
 ["owner  0x2d542dd10ff3e8eb1c50a67b68757f4acb5ce25d","factory v12  0x11c5fabe3f31b3549d8a90a857c90986b712f096",
  "createVault tx","0xcd8db10bea7eb22d13de7f64d19ec084bdc35ab2d4b6c4a9f9eaa46cfac941c0",
  "NEW vault  "+VAULT,"guardian set · token allowlist: ERC-7984 cUSDCMock only"],
 "Step one. Wallet connected. A brand new vault is created live through the version twelve factory, with a guardian, and a token allowlist that accepts only the confidential U S D C mock. This is the new vault address, created for this video."),
("STEP 2 · ENCRYPTED POLICY FIRST","Policy set BEFORE any funding",
 ["global cap $200  tx 0x7f8366a3...cee864","bound router 0x744be044f2f37c4d3c39e0b3739d85615d6551dd",
  "cap $50 / tx · $120 / period · 1-day period","setPolicy tx 0xecbe8ead...61ce63",
  "setBoundPolicy tx 0x68c99778...56d6","initiator + recipient + deadline + nonce bound",
  "On chain: ciphertext only. No cap is readable."],
 "Step two, encrypted policy first, before any funding. Global cap two hundred, then fifty dollars per transaction and one hundred twenty per period, bound to one initiator, one recipient, a deadline and a nonce. On chain there is only ciphertext. No cap is readable."),
("STEP 3 · FUND THE VAULT","Shield $1,000 into the vault",
 ["mint USDCMock   tx 0xcb0d70fd...b2b5f","approve wrapper tx 0xa79b6b9d...70041",
  "wrap / shield   tx 0xeda3eb8d...81f6b","vault funded: 1,000 cUSDCMock (ERC-7984)",
  "balance is an encrypted handle,","not a public number."],
 "Step three, fund it. Mint the mock dollar, approve the wrapper, shield one thousand into the vault as a confidential ERC seventy ninety eight four balance. The balance itself is an encrypted handle, not a public number."),
("STEP 4 · LEGIT SPEND $40","$40 settles · within encrypted caps",
 ["execute tx","0xc3f58ba6bb4c3f56fc669096181ea83a09eb44728025eaba13b7551bf3d0a09f",
  "gas 1,835,893 · status success","owner-decrypted result: true · moved $40",
  "amount was encrypted end to end.","public event: one generic Activity log."],
 "Step four, a legitimate forty dollar spend. It settles, real confidential tokens move, and only the owner can decrypt the result: true, forty dollars moved. Publicly, the chain shows one generic activity event, nothing about the amount or the caps."),
("STEP 5 · ATTACK $900","Blocked · exactly $0 moves",
 ["drain tx","0xf59124f231186ad7223f6d25a012ae39be3f8ceeace40a417d4640c4c9cb568e",
  "gas 1,784,593 · status success, no revealing revert","settled amount = select(ok, amount, 0) = $0",
  "attacker learns one bit: no.","not which cap failed, not how close."],
 "Step five, the attack. Nine hundred dollars, no new signature. Blocked, exactly zero moves, and there is no revealing revert. The settled amount is selected homomorphically to zero. The attacker learns one bit, no, not which cap failed or how close they were."),
("STEP 6 · FREEZE + AUDITOR","Panic freeze · scoped auditor",
 ["freeze tx 0x8824e33e...0f630d","frozen spend tx 0xdbc03a09...5abca21 -> $0",
  "same event shape as pass and block","auditor tx 0xa0464f77...c7e12c",
  "auditor: caps + spent only, NO balance","read-only · 7-day expiry · cannot move funds",
  "auditor is never the guardian, never the spender."],
 "Step six, panic freeze. A frozen spend settles zero with the identical event shape. Then a scoped auditor is granted read only disclosure of caps and spent, no balance, expiring in seven days, unable to move funds. The auditor is never the guardian and never the spender."),
("STEP 7 · TIMELOCK QUEUE","Sensitive actions must wait 3600s",
 ["enableTimelock tx 0x565c02a5...32588f","queue unfreeze tx 0x8ee043cd...abae",
  "queue policy change tx 0x53fdf16a...94c","unfreeze, policy, auditor, guardian, owner:",
  "all queued first, executed only after delay,","inside a bounded execution window.",
  "Freeze and revoke stay instant. Panic path first."],
 "Step seven, timelock. Sensitive actions, unfreeze, policy change, auditor grant, guardian and ownership, must queue and wait thirty six hundred seconds before execution, inside a bounded window. Freeze and revoke stay instant, because the panic path comes first."),
("STEP 8 · VERIFY IT YOURSELF","Open every transaction on BscScan",
 ["vault  "+VAULT,"testnet.bscscan.com/address/"+VAULT,
  "$40  0xc3f58ba6...a09f   $900  0xf59124f2...568e","frozen 0xdbc03a09...ca21  auditor 0xa0464f77...e12c",
  "202 contract + 96 frontend tests, 0 failing","Sourcify exact_match + BscScan verified (v12 core)",
  "Honest limits: metadata minimized, not erased.","testnet only · audit before mainnet."],
 "Verify it yourself. Every transaction in this video is on B S C testnet under this vault address, open it on BscScan. Two hundred two contract and ninety six frontend tests pass. Honest limits: metadata is minimized, not erased, and this is testnet, audit before mainnet. BlindGuard: approvals you cannot read, limits attackers cannot read at rest."),
]
def card(i,step,title,lines):
    img=Image.new("RGB",(W,H),BG);d=ImageDraw.Draw(img)
    d.rectangle([0,0,W,10],fill=YEL)
    d.text((52,34),"BlindGuard v12 · LIVE",font=F(B,34),fill=TXT)
    d.text((W-52-d.textlength(step,font=F(B,22)),42),step,font=F(B,22),fill=YEL)
    d.text((52,92),title,font=F(B,44),fill=GRN if i in(4,) else RED if i in(0,5) else TXT)
    d.rounded_rectangle([44,162,W-44,H-104],16,fill=CARD,outline=LINE,width=2)
    y=188
    for ln in lines:
        col=GRN if ("$0" in ln or "success" in ln or "true" in ln) else CYN if ln.startswith("0x") or "tx 0x" in ln else TXT
        d.text((72,y),ln,font=F(M,23),fill=col);y+=40
    d.text((52,H-78),f"{i+1} / {len(SCENES)}   BSC testnet chain 97 · real transactions · no simulation in this cut",font=F(R,20),fill=MUT)
    return img
def dur(p): return float(subprocess.check_output(["ffprobe","-v","error","-show_entries","format=duration","-of","csv=p=0",p],text=True).strip())
def srt_time(t):
    h,m,s=int(t//3600),int(t%3600//60),t%60;return f"{h:02d}:{m:02d}:{s:06.3f}".replace(".",",")
segs=[];srt=[];tcur=0;idx=1
for i,(step,title,lines,vo) in enumerate(SCENES):
    mp3=os.path.join(WORK,f"vo{i}.mp3")
    if not os.path.exists(mp3):
        subprocess.run(["/opt/hatch/bin/tts","speak","--language","en","--output",mp3,"--text-stdin"],input=vo.encode(),check=True)
    d=dur(mp3)/1.12+0.3;print(i,round(d,1))
    img=os.path.join(WORK,f"card{i}.png");card(i,step,title,lines).save(img)
    seg=os.path.join(WORK,f"seg{i}.mp4")
    subprocess.run(["ffmpeg","-y","-v","error","-loop","1","-i",img,"-i",mp3,"-t",f"{d:.3f}","-r","24",
      "-vf",f"zoompan=z='min(1+0.0005*on,1.035)':d=1:s=1280x720:fps=24",
      "-c:v","libx264","-preset","veryfast","-crf","23","-pix_fmt","yuv420p","-c:a","aac","-b:a","96k","-af","atempo=1.12,apad","-shortest",seg],check=True)
    segs.append(seg)
    sents=re.split(r"(?<=[.!?])\s+",vo);total=sum(len(s) for s in sents);t=tcur
    for s in sents:
        sd=d*len(s)/total;srt.append(f"{idx}\n{srt_time(t)} --> {srt_time(t+sd)}\n"+"\n".join(textwrap.wrap(s,56))+"\n");idx+=1;t+=sd
    tcur+=d
print("total",round(tcur,1));assert tcur<178
lst=os.path.join(WORK,"list.txt");open(lst,"w").write("".join(f"file '{s}'\n" for s in segs))
srt_path=os.path.join(OUT,"blindguard-v12-live-demo.srt");open(srt_path,"w").write("\n".join(srt))
raw=os.path.join(WORK,"raw.mp4");subprocess.run(["ffmpeg","-y","-v","error","-f","concat","-safe","0","-i",lst,"-c","copy",raw],check=True)
out=os.path.join(OUT,"blindguard-v12-live-demo.mp4")
style="FontName=DejaVu Sans,FontSize=13,Bold=1,PrimaryColour=&HFFFFFF,BackColour=&HA0000000,BorderStyle=4,Outline=1,Shadow=0,MarginV=14"
subprocess.run(["ffmpeg","-y","-v","error","-i",raw,"-vf",f"subtitles={srt_path}:force_style='{style}'","-c:v","libx264","-preset","veryfast","-crf","23","-pix_fmt","yuv420p","-c:a","copy","-movflags","+faststart",out],check=True)
print("VIDEO",out,round(dur(out),2),os.path.getsize(out))
