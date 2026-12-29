#!/usr/bin/env python3
"""BlindGuard v12 ONE video: real web recording driving real BSC-testnet txs.
Frames + run-final.json come from work-v12-web-live/record-live.mjs (final).
Each recorded scene is time-lapsed to its narration; final card lists full
transaction hashes from that same run."""
import os, re, subprocess, textwrap, json
from PIL import Image, ImageDraw, ImageFont
OUT = os.path.dirname(os.path.abspath(__file__))
WORK = os.path.join(OUT, "work-v12-web-live")
FR = os.path.join(WORK, "frames-final")
run = json.load(open(os.path.join(WORK, "run-final.json")))
VAULT = run["vault"]; TXS = run["txs"]
W, H = 1280, 720
BG, CARD, LINE = (8, 11, 18), (16, 22, 34), (38, 48, 70)
TXT, MUT, YEL, GRN, RED, CYN = (235,238,245),(160,170,190),(240,185,11),(74,222,128),(248,113,113),(56,189,248)
FD = "/usr/share/fonts/truetype/dejavu/"
def F(n, s): return ImageFont.truetype(FD + n, s)
B, R, M = "DejaVuSans-Bold.ttf", "DejaVuSans.ttf", "DejaVuSansMono.ttf"

# (scene name in run-final.json, narration)
SCENES = [
 ("intro", "BlindGuard version twelve. One video, the real web page, real transactions on B S C testnet. Encrypted spending caps attackers cannot read at rest."),
 ("connect", "Step one, connect the test wallet on chain ninety seven."),
 ("create-vault", "Step two, create my own vault through the version twelve factory. The page verifies the token and that I am the owner before switching."),
 ("policy", "Step three, encrypted policy before any funding: fifty dollars per transaction, one hundred twenty per period, under a two hundred global cap. On chain, only ciphertext."),
 ("fund", "Step four, mint one thousand mock dollars, approve exactly that amount, and shield one thousand into the vault."),
 ("spend40", "Step five, reconnect as the spender and spend forty dollars. The owner decrypts the result: passed, forty dollars moved. The amount stayed encrypted."),
 ("drain900", "Step six, the Butter style attack: nine hundred dollars, no new signature. Blocked. Exactly zero moves, and the attacker learns one bit: no."),
 ("freeze", "Step seven, panic freeze. A frozen spend settles exactly zero, with the same generic event as pass and block."),
 ("auditor", "Step eight, grant a scoped auditor: read only caps and spent, no balance, seven day expiry, cannot move funds."),
 ("timelock", "Step nine, enable the thirty six hundred second timelock, then queue the unfreeze. Sensitive actions must wait, then execute."),
 ("proof", "Every hash in this live log is a real testnet transaction from this recording. Verify them yourself on BscScan."),
]
def proof_card():
    img = Image.new("RGB", (W, H), BG); d = ImageDraw.Draw(img)
    d.rectangle([0, 0, W, 10], fill=YEL)
    d.text((48, 28), "BlindGuard v12 · verify every transaction", font=F(B, 34), fill=TXT)
    d.text((48, 76), f"vault {VAULT}", font=F(M, 20), fill=GRN)
    d.text((48, 104), f"testnet.bscscan.com/address/{VAULT}", font=F(M, 19), fill=CYN)
    labels = ["create vault", "set global cap", "set policy $50/$120", "mint $1,000", "approve exact",
              "shield $1,000", "spend $40 PASS", "owner decrypt", "drain $900 BLOCKED $0", "owner decrypt",
              "panic freeze", "frozen spend $0", "owner decrypt", "grant auditor", "enable timelock 3600s",
              "queue unfreeze"]
    y = 142
    for i, tx in enumerate(TXS[:16]):
        lab = labels[i] if i < len(labels) else "tx"
        col = GRN if "PASS" in lab else RED if "BLOCKED" in lab or "frozen" in lab else TXT
        d.text((48, y), lab, font=F(B, 17), fill=col)
        d.text((330, y), tx["hash"], font=F(M, 16.5), fill=CYN)
        y += 30
    d.text((48, y + 6), "202 contract + 96 frontend tests · Sourcify exact_match + BscScan verified (v12 core)", font=F(R, 19), fill=MUT)
    d.text((48, y + 36), "Honest limits: metadata minimized, not erased · testnet only · audit before mainnet", font=F(R, 19), fill=YEL)
    return img

def dur(p): return float(subprocess.check_output(["ffprobe","-v","error","-show_entries","format=duration","-of","csv=p=0",p], text=True).strip())
def srt_time(t):
    h, m, s = int(t//3600), int(t%3600//60), t%60
    return f"{h:02d}:{m:02d}:{s:06.3f}".replace(".", ",")

starts = {s["name"]: s["startFrame"] for s in run["scenes"]}
order = [s["name"] for s in run["scenes"]]
segs, srt, tcur, idx = [], [], 0.0, 1
all_scenes = SCENES + [("proof-card",
  "Full transaction hashes, vault address and explorer link are on screen. Zero policy numbers were ever publicly decrypted. BlindGuard: approvals you cannot read, limits attackers cannot read at rest.")]
for i, (name, vo) in enumerate(all_scenes):
    mp3 = os.path.join(WORK, f"fvo{i}.mp3")
    if not os.path.exists(mp3):
        subprocess.run(["/opt/hatch/bin/tts","speak","--language","en","--output",mp3,"--text-stdin"], input=vo.encode(), check=True)
    d = dur(mp3) / 1.08 + 0.4
    seg = os.path.join(WORK, f"fseg{i}.mp4")
    if name == "proof-card":
        img = os.path.join(WORK, "proof-card.png"); proof_card().save(img)
        subprocess.run(["ffmpeg","-y","-v","error","-loop","1","-i",img,"-i",mp3,"-t",f"{d:.3f}","-r","24",
          "-vf","zoompan=z='min(1+0.0004*on,1.03)':d=1:s=1280x720:fps=24",
          "-c:v","libx264","-preset","veryfast","-crf","23","-pix_fmt","yuv420p",
          "-c:a","aac","-b:a","96k","-af","atempo=1.08,apad","-shortest",seg], check=True)
    else:
        a = starts[name]
        nxt = order[order.index(name) + 1]
        b = starts[nxt]; n = max(b - a, 1); fps = n / d
        print(name, "frames", a, b, "dur", round(d, 1))
        subprocess.run(["ffmpeg","-y","-v","error","-framerate",f"{fps:.4f}","-start_number",str(a),
          "-i",os.path.join(FR,"f%05d.png"),"-i",mp3,"-t",f"{d:.3f}",
          "-vf","fps=24,scale=1280:720","-c:v","libx264","-preset","veryfast","-crf","23","-pix_fmt","yuv420p",
          "-c:a","aac","-b:a","96k","-af","atempo=1.08,apad","-shortest",seg], check=True)
    segs.append(seg)
    sents = re.split(r"(?<=[.!?])\s+", vo); total = sum(len(s) for s in sents); t = tcur
    for s in sents:
        sd = d * len(s) / total
        srt.append(f"{idx}\n{srt_time(t)} --> {srt_time(t+sd)}\n" + "\n".join(textwrap.wrap(s, 56)) + "\n")
        idx += 1; t += sd
    tcur += d
print("total", round(tcur, 1)); assert tcur < 178, tcur
lst = os.path.join(WORK, "flist.txt"); open(lst, "w").write("".join(f"file '{s}'\n" for s in segs))
srt_path = os.path.join(OUT, "blindguard-v12-web-live-demo.srt"); open(srt_path, "w").write("\n".join(srt))
raw = os.path.join(WORK, "fraw.mp4")
subprocess.run(["ffmpeg","-y","-v","error","-f","concat","-safe","0","-i",lst,"-c","copy",raw], check=True)
out = os.path.join(OUT, "blindguard-v12-web-live-demo.mp4")
style = "FontName=DejaVu Sans,FontSize=13,Bold=1,PrimaryColour=&HFFFFFF,BackColour=&HA0000000,BorderStyle=4,Outline=1,Shadow=0,MarginV=14"
subprocess.run(["ffmpeg","-y","-v","error","-i",raw,"-vf",f"subtitles={srt_path}:force_style='{style}'",
  "-c:v","libx264","-preset","veryfast","-crf","23","-pix_fmt","yuv420p","-c:a","copy","-movflags","+faststart",out], check=True)
# evidence json for this run
ev = {"network": "BNB Smart Chain Testnet", "chainId": 97, "vault": VAULT,
      "factory": run["factory"], "owner": run["owner"], "auditor": run["auditor"],
      "video": "evidence/blindguard-v12-web-live-demo.mp4", "runAt": run["runAt"],
      "txs": TXS, "explorer": f"https://testnet.bscscan.com/address/{VAULT}"}
json.dump(ev, open(os.path.join(OUT, "web-live-v12-run.json"), "w"), indent=2)
print("VIDEO", out, round(dur(out), 2), os.path.getsize(out))
