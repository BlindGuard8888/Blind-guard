#!/usr/bin/env python3
"""BlindGuard v12 detailed video: real web recording + narration + evidence cards, <180s."""
import os, re, subprocess, textwrap, json, time, signal
from PIL import Image, ImageDraw, ImageFont
OUT=os.path.dirname(os.path.abspath(__file__)); WORK=os.path.join(OUT,"work-v12-web"); FR=os.path.join(WORK,"frames")
os.makedirs(FR,exist_ok=True)
VAULT="0x107f59483Dd816CFa36797527704c74c22373F61"; FACTORY="0x11c5fabe3f31b3549d8a90a857c90986b712f096"
W,H=1280,720; BG,CARD,LINE=(11,14,20),(19,24,36),(35,43,61)
TXT,MUT,YEL,GRN,RED=(230,233,240),(154,163,184),(240,185,11),(74,222,128),(248,113,113)
FD="/usr/share/fonts/truetype/dejavu/"
def F(n,s): return ImageFont.truetype(FD+n,s)
B,R,M="DejaVuSans-Bold.ttf","DejaVuSans.ttf","DejaVuSansMono.ttf"
def card(sub,title,rows):
    img=Image.new("RGB",(W,H),BG);d=ImageDraw.Draw(img)
    d.text((56,40),"BlindGuard",font=F(B,52),fill=TXT)
    d.text((58,104),"Approvals you can't read. Limits attackers can't read at rest.",font=F(R,25),fill=YEL)
    d.text((58,140),sub,font=F(R,22),fill=MUT)
    d.rounded_rectangle([48,186,W-48,H-118],16,fill=CARD,outline=LINE,width=2);y=212
    d.text((76,y),title,font=F(B,30),fill=TXT);y+=56
    for label,value,color in rows:
        if label:
            d.text((76,y),label,font=F(R,23),fill=MUT)
            vw=d.textlength(value,font=F(M if value.startswith("0x") else B,23))
            d.text((W-76-vw,y),value,font=F(M if value.startswith("0x") else B,23),fill=color);y+=40
            d.line([76,y-8,W-76,y-8],fill=LINE,width=1)
        else:
            for ln in textwrap.wrap(value,74): d.text((76,y),ln,font=F(R,24),fill=color);y+=34
            y+=8
    return img
# kind: card / web(index)
SCENES=[
 ("card",("Confidential approval firewall · Zama track, BNB Privacy Hackathon","BlindGuard v12 LIVE · BSC testnet (chain 97)",
   [("Vault v12 (live)",VAULT,GRN),("Factory (live)",FACTORY,GRN),("Token","ERC-7984 cUSDCMock",TXT),
    ("Sourcify + BscScan","exact_match + verified, 4 contracts",GRN),("","This video records the real web demo, step by step.",MUT)]),
  "BlindGuard. Approvals you cannot read. Limits attackers cannot read at rest. A confidential approval firewall on the Zama Protocol, version twelve, live on BNB Smart Chain testnet. This video records the real web demo, step by step."),
 ("web",0,"Here is the live web page. The ButterSwap lesson is at the top: standing unlimited approvals drained millions, victims signed nothing new. Below, the owner vault shows only encrypted values: balance, per-transaction cap, period cap and spent are all locked."),
 ("web",1,"Only the owner can decrypt the policy: fifty dollars per transaction, one hundred twenty per period. Now a legitimate forty-dollar spend. It passes the encrypted caps and executes. The amount itself was encrypted on chain."),
 ("web",2,"Now the attack: a Butter-style nine-hundred-dollar drain, with no new signature. Blocked. Exactly zero moves, and the attacker learns only no, not which limit failed or how close they were. Publicly, pass and block emit the identical generic event."),
 ("web",3,"Panic freeze stops the router instantly. A frozen spend settles exactly zero, with the same event shape, no revealing revert. Then the owner grants an auditor read-only disclosure: caps and spent only, no balance, expiring in seven days, cannot move funds."),
 ("web",4,"This is the live on-chain section. The shared vault is inspect-only; step two is required: deploy your own vault through the factory, set the encrypted policy before shielding, then fund it. Sensitive actions go through a timelock queue: queue, wait, execute."),
 ("card",("Live proof · real transactions on BSC testnet","$40 settles · $900 blocked · frozen settles $0",
   [("$40 bound spend","0xc1b39836…883f31a  moved $40",GRN),("$900 drain attempt","0x50ffbed3…dc29605  moved $0",RED),
    ("Frozen $10 attempt","0x11da54c1…f8109  moved $0",TXT),("Tests","202 contract + 96 frontend, 0 failing",GRN),
    ("Owner","2-of-3 multisig · timelock 3600s",TXT)]),
  "Live proof, real transactions: forty dollars settles, nine hundred is blocked with zero moved, frozen settles zero. Two hundred two contract plus ninety-six frontend tests, zero failing. Ownership sits with a two-of-three multisig."),
 ("card",("Honest limits + close","What BlindGuard does not do",
   [("Protects","funds inside the vault only",YEL),("Old approvals elsewhere","still must be revoked",YEL),
    ("Metadata","minimized, not erased",YEL),("Status","BSC testnet · v12 live",GRN),
    ("","@zama @BNBCHAIN #ZamaDeveloperProgram",GRN)]),
  "Honest limits: BlindGuard protects funds inside the vault. Old approvals elsewhere still need revoking. Metadata is minimized, not erased. This is testnet, not mainnet-ready without a production wrapper and audit. BlindGuard: approvals you cannot read; limits attackers cannot read at rest."),
]
def dur(p): return float(subprocess.check_output(["ffprobe","-v","error","-show_entries","format=duration","-of","csv=p=0",p],text=True).strip())
def srt_time(t):
    h,m,s=int(t//3600),int(t%3600//60),t%60; return f"{h:02d}:{m:02d}:{s:06.3f}".replace(".",",")
def main():
    durs=[];audios=[]
    for i,sc in enumerate(SCENES):
        vo=sc[2]; mp3=os.path.join(WORK,f"vo{i}.mp3")
        if not os.path.exists(mp3):
            subprocess.run(["/opt/hatch/bin/tts","speak","--language","en","--output",mp3,"--text-stdin"],input=vo.encode(),check=True)
        d=dur(mp3)+0.5; durs.append(d); audios.append(mp3); print(i,sc[0],round(d,1))
    print("total",round(sum(durs),1)); assert sum(durs)<178, sum(durs)
    web_durs=[durs[i] for i,sc in enumerate(SCENES) if sc[0]=="web"]
    # serve frontend dist + record real web
    if not os.path.exists(os.path.join(FR,"scenes.json")):
        server=subprocess.Popen(["python3","-m","http.server","8791","--directory",os.path.join(OUT,"..","frontend","dist")],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
        time.sleep(1.5)
        try: subprocess.run(["node",os.path.join(WORK,"record.mjs"),json.dumps(web_durs),FR],check=True,timeout=300)
        finally: server.terminate()
    starts=json.load(open(os.path.join(FR,"scenes.json")))["sceneStarts"]; print("starts",starts)
    segs=[];srt=[];tcur=0.0;idx=1
    for i,sc in enumerate(SCENES):
        d=durs[i]; seg=os.path.join(WORK,f"seg{i}.mp4")
        if sc[0]=="card":
            img=os.path.join(WORK,f"card{i}.png"); card(*sc[1]).save(img)
            subprocess.run(["ffmpeg","-y","-v","error","-loop","1","-i",img,"-i",audios[i],"-t",f"{d:.3f}","-r","24",
             "-vf","zoompan=z='min(1+0.0006*on,1.04)':d=1:s=1280x720:fps=24","-c:v","libx264","-preset","veryfast","-crf","24",
             "-pix_fmt","yuv420p","-c:a","aac","-b:a","96k","-af","apad","-shortest",seg],check=True)
        else:
            wi=sc[1]; a,b=starts[wi],starts[wi+1]; n=max(b-a,1); fps=n/d
            subprocess.run(["ffmpeg","-y","-v","error","-framerate",f"{fps:.4f}","-start_number",str(a),
             "-i",os.path.join(FR,"f%05d.png"),"-i",audios[i],"-t",f"{d:.3f}",
             "-vf","fps=24,scale=1280:720","-c:v","libx264","-preset","veryfast","-crf","24","-pix_fmt","yuv420p",
             "-c:a","aac","-b:a","96k","-af","apad","-shortest",seg],check=True)
        segs.append(seg)
        sents=re.split(r"(?<=[.!?])\s+",sc[2]); total=sum(len(s) for s in sents); t=tcur
        for s in sents:
            sd=d*len(s)/total
            srt.append(f"{idx}\n{srt_time(t)} --> {srt_time(t+sd)}\n"+"\n".join(textwrap.wrap(s,58))+"\n");idx+=1;t+=sd
        tcur+=d
    lst=os.path.join(WORK,"list.txt"); open(lst,"w").write("".join(f"file '{s}'\n" for s in segs))
    srt_path=os.path.join(OUT,"blindguard-v12-web-demo.srt"); open(srt_path,"w").write("\n".join(srt))
    raw=os.path.join(WORK,"raw.mp4")
    subprocess.run(["ffmpeg","-y","-v","error","-f","concat","-safe","0","-i",lst,"-c","copy",raw],check=True)
    out=os.path.join(OUT,"blindguard-v12-web-demo.mp4")
    style="FontName=DejaVu Sans,FontSize=15,Bold=1,PrimaryColour=&HFFFFFF,BackColour=&HA0000000,BorderStyle=4,Outline=1,Shadow=0,MarginV=18"
    subprocess.run(["ffmpeg","-y","-v","error","-i",raw,"-vf",f"subtitles={srt_path}:force_style='{style}'",
     "-c:v","libx264","-preset","veryfast","-crf","24","-pix_fmt","yuv420p","-c:a","copy","-movflags","+faststart",out],check=True)
    print("VIDEO",out,round(dur(out),2),"s",os.path.getsize(out),"bytes")
if __name__=="__main__": main()
