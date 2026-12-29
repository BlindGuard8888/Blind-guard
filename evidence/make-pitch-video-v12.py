#!/usr/bin/env python3
"""BlindGuard pitch video v12, generated 2026-12-29: 202+96 tests, LIVE BSC testnet, Sourcify exact_match + BscScan verified."""
import os, re, subprocess, textwrap
from PIL import Image, ImageDraw, ImageFont

OUT = os.path.dirname(os.path.abspath(__file__))
WORK = os.path.join(OUT, "work-v12")
os.makedirs(WORK, exist_ok=True)

V7 = "0x107f59483Dd816CFa36797527704c74c22373F61"
FACTORY = "0x11c5fabe3f31b3549d8a90a857c90986b712f096"
V6 = "0x13bbf3e0fe1b4f698f988abf4fe8b94514d5fd28"
TX40 = "0xc1b39836c3e180b53dcad267b82575b50fb51181339d3abc6de973c5e883f31a"
TX900 = "0x50ffbed300d6a396f88c6ca3690058cadae52dd1737c662dcec39f713dc29605"
TXAUD = "0x491f728c2531a2adf06efdf2900a1fdb8248025811e542c6eca2c2aa9896e42f"
TAG = "Approvals you can't read. Limits attackers can't read at rest."
W, H = 1280, 720
BG, CARD, LINE = (11, 14, 20), (19, 24, 36), (35, 43, 61)
TXT, MUT, YEL, GRN, RED = (230,233,240), (154,163,184), (240,185,11), (74,222,128), (248,113,113)
FD = "/usr/share/fonts/truetype/dejavu/"
def F(name, size): return ImageFont.truetype(FD + name, size)
B, R, M = "DejaVuSans-Bold.ttf", "DejaVuSans.ttf", "DejaVuSansMono.ttf"

def card(subtitle, title, rows):
    img = Image.new("RGB", (W, H), BG); d = ImageDraw.Draw(img)
    d.text((56, 40), "BlindGuard", font=F(B, 52), fill=TXT)
    d.text((58, 104), TAG, font=F(R, 25), fill=YEL)
    d.text((58, 140), subtitle, font=F(R, 22), fill=MUT)
    d.rounded_rectangle([48, 186, W-48, H-118], 16, fill=CARD, outline=LINE, width=2)
    y = 212
    d.text((76, y), title, font=F(B, 30), fill=TXT); y += 56
    for label, value, color in rows:
        if label:
            d.text((76, y), label, font=F(R, 23), fill=MUT)
            vw = d.textlength(value, font=F(M if value.startswith("0x") else B, 23))
            d.text((W-76-vw, y), value, font=F(M if value.startswith("0x") else B, 23), fill=color)
            y += 40
            d.line([76, y-8, W-76, y-8], fill=LINE, width=1)
        else:
            for ln in textwrap.wrap(value, 74):
                d.text((76, y), ln, font=F(R, 24), fill=color); y += 34
            y += 8
    return img

SCENES = [
 ("Confidential approval firewall · Zama track, BNB Privacy Hackathon",
  "BlindGuard v12 LIVE · BSC testnet (chain 97)",
  [("Vault v12 (live)", V7, GRN), ("Factory (live)", FACTORY, GRN), ("Token", "ERC-7984 cUSDCMock", TXT),
   ("Sourcify + BscScan", "exact_match + verified, 4 contracts", GRN),
   ("", "Encrypted spending limits, minimized metadata.", MUT)],
  "BlindGuard. Approvals you can't read. Limits attackers can't read at rest. "
  "A confidential approval firewall on the Zama Protocol. Version twelve, the factory, "
  "bound router and multisig owner are live on BNB Smart Chain testnet."),
 ("The problem — ButterSwap, 24 Dec 2026",
  "Standing unlimited approvals drained",
  [("Reported drain", "~$3.2M reportedly (Blockaid)", RED),
   ("New signatures", "none — old approvals reused", TXT),
   ("Public limited approval", "threshold readable", RED),
   ("", "Attackers can drain right up to a public limit.", MUT)],
  "On December twenty-fourth, the ButterSwap router exploit reportedly drained about "
  "three point two million dollars through standing, unlimited approvals. Victims signed "
  "nothing new. A public limited approval bounds the loss, but its threshold is readable."),
 ("The idea — encrypted spending policy",
  "No standing router approval. Ever.",
  [("Vault holds", "ERC-7984 cUSDCMock", TXT),
   ("Caps / spent / expiry / freeze", "FHE-encrypted", GRN),
   ("Spender", "whitelisted · bound · panic freeze", TXT),
   ("Shielding approval", "wrapper, exact amount only", TXT),
   ("", "Remove the encryption and this is a readable public allowance.", MUT)],
  "BlindGuard never gives a router a standing direct approval. Funds sit in a vault "
  "behind an FHE-encrypted policy: per-transaction cap, period cap, cumulative spent, "
  "expiry and freeze state, all encrypted. Shielding approves the wrapper for the exact amount only."),
 ("v12 — metadata minimized",
  "One generic event. No relationship getters.",
  [("Every action emits", "Activity(timestamp) only", GRN),
   ("Removed", "spender/auditor/expiry in logs", TXT),
   ("Frozen / expired spend", "settles 0, same event shape", TXT),
   ("Frontend", "one-time spender + recipient", TXT),
   ("", "Minimized, not erased: calldata and timing still show.", YEL)],
  "Version twelve keeps metadata minimized. Every action emits one generic Activity event. "
  "No spender, auditor or expiry in logs, no public relationship getters. Frozen or "
  "expired spends settle exactly zero with the same event shape as a pass. "
  "The frontend can generate one-time spender and recipient identities."),
 ("Live proof — $40 passes, $900 blocked",
  "Legit spend settles · Butter drain moves $0",
  [("$40 bound spend tx (v12)", TX40[:18]+"…"+TX40[-6:], GRN),
   ("$900 attempt tx (v12)", TX900[:18]+"…"+TX900[-6:], RED),
   ("Frozen $10 attempt", "blocked, $0, no revert", TXT),
   ("Timelock / cooldown", "3600s / 3600s live", TXT),
   ("", "Binary no — not which limit failed.", MUT)],
  "Live proof on version twelve. A legitimate forty-dollar bound spend settles a real "
  "confidential transfer. The nine-hundred-dollar Butter-style drain is blocked and "
  "exactly zero moves. A frozen spend also settles zero, without a revealing revert."),
 ("Evidence — tests and verification",
  "202 contract + 96 frontend tests, 0 failing",
  [("Sourcify + BscScan (4)", "exact_match + verified", GRN),
   ("Owner", "2-of-3 multisig live", TXT),
   ("Auditor", "expiring read-only disclosure", TXT),
   ("", "298 tests total, zero failing in the current suite.", MUT)],
  "Evidence: two hundred two contract plus ninety-six frontend tests, zero "
  "failing. All four live contracts are Sourcify exact match and BscScan verified. Ownership sits with a "
  "two-of-three multisig, and auditors get expiring read-only disclosure."),
 ("Honest limits + close",
  "What BlindGuard does not do",
  [("Protects", "funds inside the vault only", YEL),
   ("Old approvals elsewhere", "still must be revoked", YEL),
   ("Metadata", "minimized, not erased", YEL),
   ("Status", "BSC testnet · v12 live", GRN),
   ("", "@zama @BNBCHAIN #ZamaDeveloperProgram", GRN)],
  "Honest limits: BlindGuard protects funds inside the vault. Old approvals elsewhere "
  "still need revoking. Metadata is minimized, not erased, and this is testnet, not "
  "mainnet-ready without a production wrapper and audit. BlindGuard: approvals you "
  "can't read; limits attackers can't read at rest."),
]

def dur(path):
    return float(subprocess.check_output(["ffprobe","-v","error","-show_entries",
        "format=duration","-of","csv=p=0",path], text=True).strip())

def srt_time(t):
    h,m,s = int(t//3600), int(t%3600//60), t%60
    return f"{h:02d}:{m:02d}:{s:06.3f}".replace(".", ",")

def main():
    # narration per scene via system TTS (already rendered if present)
    segs, srt, tcur, idx = [], [], 0.0, 1
    for i,(sub,title,rows,vo) in enumerate(SCENES):
        img = os.path.join(WORK, f"scene{i}.png")
        card(sub,title,rows).save(img)
        mp3 = os.path.join(WORK, f"scene{i}.mp3")
        if not os.path.exists(mp3):
            subprocess.run(["/opt/hatch/bin/tts","speak","--language","en",
                            "--output",mp3,"--text-stdin"],
                           input=vo.encode(), check=True)
        d = dur(mp3) + 0.45
        seg = os.path.join(WORK, f"seg{i}.mp4")
        subprocess.run(["ffmpeg","-y","-v","error","-loop","1","-i",img,"-i",mp3,
            "-t",f"{d:.3f}","-r","24","-c:v","libx264","-preset","veryfast","-crf","26",
            "-pix_fmt","yuv420p","-c:a","aac","-b:a","96k","-af","apad","-shortest",seg], check=True)
        segs.append(seg)
        sents = re.split(r"(?<=[.!?])\s+", vo)
        total = sum(len(s) for s in sents); t = tcur
        for s in sents:
            sd = d*len(s)/total
            srt.append(f"{idx}\n{srt_time(t)} --> {srt_time(t+sd)}\n"+"\n".join(textwrap.wrap(s,58))+"\n")
            idx += 1; t += sd
        tcur += d
        print(f"scene {i}: {d:.1f}s")
    lst = os.path.join(WORK,"list.txt")
    open(lst,"w").write("".join(f"file '{s}'\n" for s in segs))
    srt_path = os.path.join(OUT,"blindguard-pitch-v12.srt")
    open(srt_path,"w").write("\n".join(srt))
    raw = os.path.join(WORK,"raw.mp4")
    subprocess.run(["ffmpeg","-y","-v","error","-f","concat","-safe","0","-i",lst,"-c","copy",raw], check=True)
    out = os.path.join(OUT,"blindguard-pitch-v12.mp4")
    style = ("FontName=DejaVu Sans,FontSize=15,Bold=1,PrimaryColour=&HFFFFFF,"
             "BackColour=&HA0000000,BorderStyle=4,Outline=1,Shadow=0,MarginV=18")
    subprocess.run(["ffmpeg","-y","-v","error","-i",raw,"-vf",
        f"subtitles={srt_path}:force_style='{style}'",
        "-c:v","libx264","-preset","veryfast","-crf","26","-pix_fmt","yuv420p",
        "-c:a","copy","-movflags","+faststart",out], check=True)
    print("video:", out, f"{dur(out):.1f}s", os.path.getsize(out), "bytes")

if __name__ == "__main__":
    main()
