"""Cut the voiceover into sentence clips and lay them on the video timeline.

Reads assets/vo_angron.mp3 + assets/vo_words.json (word timestamps from
faster-whisper), uses clip boundaries picked from a silence scan of the take, then places clips back-to-back with the gaps listed below.
Writes build/timeline.json, which both the renderer and the mixer read.
"""
import json, subprocess, numpy as np, pathlib

ROOT = pathlib.Path(__file__).parent
SR = 44100

# id, rough src start, rough src end, gap before (seconds of video before this clip starts)
CLIPS = [
    ("c1",   0.00,  4.45, 2.60),  # They put nails in his brain... and made him kill for a crowd!
    ("p1",  88.00, 92.48, 0.45),  # Some say he was born for peace. They made him a monster. (take E, at 87.84 s)
    ("c2",   4.78,  5.80, 1.90),  # Nuceria.
    ("c3",   6.08, 10.85, 0.25),  # A world ruled by the High Riders, where slaves bled for sport.
    ("c4",  11.18, 13.20, 0.50),  # The child fell from the stars.
    ("c5",  13.38, 15.00, 0.45),  # Slavers found him first.
    ("c6",  15.26, 17.72, 0.45),  # They sold him to the fighting pits of Desh'ea.
    ("c7",  17.95, 19.62, 0.50),  # The crowd wanted blood.
    ("c8",  19.95, 21.38, 0.30),  # He gave them rivers.
    # c9-o4 come from take D (appended to the take at 73.16 s): the Oenomaus beat
    ("c9",  73.14, 75.24, 4.45),  # His masters wanted more.
    ("o1",  75.30, 77.66, 0.35),  # They ordered him to kill Oenomaus,
    ("o2",  77.72, 80.20, 0.25),  # the gladiator who raised him like a son.
    ("o3",  80.45, 81.65, 0.45),  # He refused.
    ("c10", 81.80, 84.50, 1.30),  # So they drove the Butcher's Nails into his skull...
    ("o4",  84.60, 86.84, 0.30),  # ...and set him on Oenomaus anyway.
    ("c11", 26.40, 28.42, 1.60),  # The Nails punished every feeling...
    ("c12", 28.58, 29.80, 0.30),  # except rage.
    ("c13", 29.97, 32.22, 0.70),  # So he turned that rage on his masters.
    ("c14", 32.40, 33.70, 0.30),  # He broke his chains,
    ("c15", 33.70, 35.75, 0.15),  # and freed his brothers and sisters.
    ("c16", 35.95, 37.45, 0.80),  # They fled into the mountains.
    ("c17", 37.55, 39.05, 0.40),  # Hundreds became fifty.
    ("c18", 39.27, 41.28, 0.55),  # The High Riders' armies closed in.
    ("c19", 41.46, 43.50, 0.30),  # Angron would die with his family.
    ("c20", 43.82, 48.08, 0.70),  # On the eve of the final battle, a golden stranger came down from the sky.
    ("c21", 48.28, 49.88, 0.40),  # He offered Angron a legion.
    ("c22", 50.09, 51.32, 0.45),  # Angron refused.
    ("c23", 51.43, 52.62, 0.30),  # He would not leave them.
    ("c24", 52.95, 54.78, 0.50),  # So the Emperor took him anyway.
    ("c25", 55.11, 57.48, 0.95),  # His brothers and sisters died without him.
    ("c26", 57.74, 59.40, 0.80),  # He woke among the War Hounds,
    ("c27", 59.42, 62.05, 0.10),  # and killed every officer who tried to speak to him.
    ("c28", 62.27, 64.99, 0.75),  # His sons drove the Nails into their own skulls...
    ("c29", 65.00, 65.86, 0.15),  # to be like him.
    ("c30", 66.28, 67.60, 0.60),  # He gave them a new name.
    ("c31", 67.95, 69.10, 0.60),  # The World Eaters.
    ("c32", 69.50, 70.60, 1.70),  # He gained a father,
    ("c33", 70.84, 72.16, 0.35),  # and lost his family.
]
END_HOLD = 5.0


def load_audio(path):
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", str(path), "-ac", "1", "-ar", str(SR),
                          "-f", "f32le", "-"], capture_output=True, check=True).stdout
    return np.frombuffer(raw, dtype=np.float32)


def snap(audio, t, win=0.18):
    """Move a cut point to the lowest-energy 20 ms frame within +-win seconds."""
    hop = int(0.005 * SR); fl = int(0.02 * SR)
    lo = max(0, int((t - win) * SR)); hi = min(len(audio) - fl, int((t + win) * SR))
    if hi <= lo:
        return t
    best, best_e = lo, 1e9
    for i in range(lo, hi, hop):
        e = float(np.mean(audio[i:i + fl] ** 2))
        if e < best_e:
            best, best_e = i, e
    return (best + fl / 2) / SR


def main():
    audio = load_audio(ROOT / "assets/vo_angron.mp3")
    dur = len(audio) / SR
    words = json.load(open(ROOT / "assets/vo_words.json"))
    out, t = [], 0.0
    for cid, s, e, gap in CLIPS:
        # boundaries above were picked from a silence scan of the take (see README)
        s2, e2 = s, min(dur, e)
        t += gap
        cw = [{"w": w["w"], "t": round(t + (w["s"] - s2), 3)} for w in words
              if s2 <= (w["s"] + w["e"]) / 2 < e2]
        out.append({"id": cid, "src_in": round(s2, 3), "src_out": round(e2, 3),
                    "t": round(t, 3), "end": round(t + e2 - s2, 3), "words": cw})
        t += e2 - s2
    total = round(t + END_HOLD, 2)
    json.dump({"duration": total, "fps": 30, "clips": out},
              open(ROOT / "build/timeline.json", "w"), indent=1)
    for c in out:
        print(f'{c["id"]:>4} T={c["t"]:6.2f}-{c["end"]:6.2f}  src {c["src_in"]:6.2f}-{c["src_out"]:6.2f}  '
              + " ".join(w["w"] for w in c["words"]))
    print("duration", total)


if __name__ == "__main__":
    main()
