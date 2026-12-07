"""Procedural score + sound design + voiceover mix for the Angron short.

Reads build/cues.json (SFX cues + music sections exported by the renderer) and
build/timeline.json (voiceover clips), writes build/mix.wav (48 kHz stereo).
Everything is synthesised here, so there is no licensed music in the video.
"""
import json, pathlib, subprocess
import numpy as np
from scipy import signal

ROOT = pathlib.Path(__file__).parent
SR = 48000
RNG = np.random.default_rng(7)


# ---------------- building blocks ----------------
def tt(d):
    return np.arange(int(d * SR)) / SR


def lerp_(a, b, k):
    return a + (b - a) * k


def env_ad(n, a, d, curve=4.0):
    t = np.arange(n) / SR
    e = np.where(t < a, t / max(a, 1e-4), np.exp(-(t - a) * curve / max(d, 1e-4)))
    return e


def env_asr(n, a, r):
    t = np.arange(n) / SR; d = n / SR
    return np.clip(np.minimum(t / max(a, 1e-4), (d - t) / max(r, 1e-4)), 0, 1)


def noise(n):
    return RNG.standard_normal(n)


def lp(x, f, order=2):
    return signal.sosfilt(signal.butter(order, min(f, SR / 2 - 100), 'low', fs=SR, output='sos'), x)


def hp(x, f, order=2):
    return signal.sosfilt(signal.butter(order, f, 'high', fs=SR, output='sos'), x)


def bp(x, f1, f2, order=2):
    return signal.sosfilt(signal.butter(order, [f1, min(f2, SR / 2 - 100)], 'band', fs=SR, output='sos'), x)


def saw(f, t):
    ph = np.cumsum(np.broadcast_to(f, t.shape) / SR) if np.ndim(f) else f * t
    return 2 * (ph % 1.0) - 1


def sine_sweep(f0, f1, d, curve='exp'):
    t = tt(d)
    f = f0 * (f1 / f0) ** (t / d) if curve == 'exp' else f0 + (f1 - f0) * t / d
    return np.sin(2 * np.pi * np.cumsum(f) / SR)


def metal(freqs, d, decay, amp=1.0):
    t = tt(d); x = np.zeros_like(t)
    for i, f in enumerate(freqs):
        x += np.sin(2 * np.pi * f * t + RNG.random() * 6) * np.exp(-t * decay * (1 + i * .35)) / (1 + i * .5)
    return x * amp


def kick(f0=150, f1=42, d=.5, decay=7):
    t = tt(d); x = sine_sweep(f0, f1, d) * np.exp(-t * decay)
    return x


def reverb_ir(d=2.4, decay=3.2, seed=3):
    r = np.random.default_rng(seed); n = int(d * SR); t = np.arange(n) / SR
    ir = np.stack([r.standard_normal(n), r.standard_normal(n)], 1) * np.exp(-t * decay)[:, None]
    ir[:, 0] = lp(ir[:, 0], 6000); ir[:, 1] = lp(ir[:, 1], 6000)
    return ir / np.sqrt((ir ** 2).sum(0))


# ---------------- SFX ----------------
def sfx(kind, g=1.0, dur=None):
    if kind == 'alarm':
        t = tt(.42); f = np.where(t < .21, 880, 660)
        x = np.sign(np.sin(2 * np.pi * np.cumsum(f) / SR)) * env_asr(len(t), .01, .05)
        return lp(x, 2500) * .22 * g
    if kind in ('whoosh', 'cut'):
        d = .7 if kind == 'whoosh' else .38; n = int(d * SR)
        e = np.sin(np.pi * np.linspace(0, 1, n)) ** 2
        x = bp(noise(n), 250, 2600) * e
        return x * (.35 if kind == 'whoosh' else .16) * g
    if kind == 'boom':
        x = kick(110, 30, 2.2, 2.2) * 1.0 + lp(noise(int(2.2 * SR)), 220) * env_ad(int(2.2 * SR), .005, 1.1) * .6
        return x * .9 * g
    if kind == 'impact':
        n = int(1.2 * SR)
        x = kick(170, 40, 1.2, 5) + hp(noise(n), 1500) * env_ad(n, .001, .06) * .6 + lp(noise(n), 300) * env_ad(n, .002, .5) * .5
        return x * .85 * g
    if kind == 'hit':
        return kick(140, 50, .6, 7) * .6 * g
    if kind == 'tick':
        n = int(.05 * SR); t = tt(.05)
        x = np.sin(2 * np.pi * 2100 * t) * np.exp(-t * 90) + hp(noise(n), 3000) * np.exp(-t * 200) * .5
        return x * .13 * g
    if kind == 'lock':
        return (metal([310, 470, 1180, 2230], .9, 6) + kick(120, 60, .9, 10) * .8) * .5 * g
    if kind == 'riser':
        d = 1.0; t = tt(d); n = len(t)
        x = sine_sweep(180, 900, d) * (t / d) ** 2 * .4 + hp(noise(n), 1500) * (t / d) ** 3 * .5
        return x * .5 * g
    if kind == 'ping':
        t = tt(1.4); return np.sin(2 * np.pi * 1320 * t) * np.exp(-t * 4) * .18 * g
    if kind == 'chain':
        n = int(.7 * SR); x = np.zeros(n)
        for i in range(9):
            s = int(RNG.random() * .45 * SR); m = metal([2400 + RNG.random() * 2500, 3900 + RNG.random() * 2000], .2, 25)
            x[s:s + len(m)] += m[:n - s] * (.5 + RNG.random() * .5)
        return x * .22 * g
    if kind == 'gate':
        n = int(1.4 * SR); t = tt(1.4)
        x = bp(noise(n), 150, 700) * (0.6 + .4 * np.sin(2 * np.pi * 13 * t)) * env_asr(n, .1, .3) + kick(80, 40, 1.4, 3) * .5
        return x * .45 * g
    if kind in ('crowd', 'cheer', 'roar', 'charge'):
        d = dur or {'cheer': 2.2, 'roar': 2.6, 'charge': 2.5}.get(kind, 4.0); n = int(d * SR); t = tt(d)
        base = bp(noise(n), 350, 2400, 2)
        mod = 0.6 + 0.4 * np.interp(t, np.linspace(0, d, int(d * 3) + 2), RNG.random(int(d * 3) + 2))
        x = base * mod * env_asr(n, .4 if kind == 'crowd' else .15, .8)
        if kind in ('roar', 'charge'): x += lp(noise(n), 300) * env_asr(n, .1, .9) * 1.2
        lvl = {'crowd': .18, 'cheer': .4, 'roar': .45, 'charge': .4}[kind]
        return x * lvl * g
    if kind == 'thud':
        return kick(90, 40, .5, 9) * .55 * g
    if kind == 'chainswing':
        n = int(.75 * SR); x = np.zeros(n)
        w = sfx('whoosh', .8); x[:len(w)] += w[:n]
        c = sfx('chain', 1.2); x[:len(c)] += c[:n]
        return x * g
    if kind == 'clang':
        n = int(1.2 * SR)
        return (metal([520, 1230, 2110, 3420], 1.2, 3.5) + hp(noise(n), 2000) * env_ad(n, .001, .04)) * .5 * g
    if kind == 'clink':
        n = int(.6 * SR)
        x = metal([1850, 2920, 4710], .6, 9) * .8 + kick(120, 55, .6, 12) * .9 + hp(noise(n), 3000) * env_ad(n, .001, .02) * .5
        return x * .5 * g
    if kind == 'drill':
        d = dur or 2.5; t = tt(d); n = len(t)
        f = 170 + 30 * np.sin(2 * np.pi * .7 * t)
        x = (saw(f, t) * .6 + saw(f * 2.01, t) * .3) * (0.7 + .3 * np.sin(2 * np.pi * 28 * t))
        return bp(x, 200, 3000) * env_asr(n, .15, .3) * .12 * g
    if kind == 'shatter':
        n = int(.6 * SR); x = hp(noise(n), 2500) * env_ad(n, .001, .25) * .5
        for _ in range(8):
            s = int(RNG.random() * .2 * SR); m = metal([3000 + RNG.random() * 4000], .3, 18); x[s:s + len(m)] += m[:n - s] * .4
        return x * .35 * g
    if kind == 'heart':
        n = int(.5 * SR); x = np.zeros(n); k1 = kick(70, 40, .3, 14); x[:len(k1)] += k1
        s = int(.17 * SR); x[s:s + len(k1)] += k1[:n - s] * .65
        return lp(x, 200) * .75 * g
    if kind == 'braam':
        d = 2.6; t = tt(d); n = len(t)
        x = sum(saw(f * (1 + dt), t) for f in (55, 82.4, 110, 65.4) for dt in (-.004, .004))
        y = lp(x, 650, 4) * .7 + lp(x, 1800, 2) * np.exp(-t * 3) * .5
        y = np.tanh(y * 1.4) * env_asr(n, .04, 1.4)
        return y * .32 * g
    if kind == 'snap':
        n = int(.8 * SR)
        return (hp(noise(n), 1800) * env_ad(n, .0005, .05) * .9 + metal([780, 1960, 3300], .8, 7) * .6) * .55 * g
    if kind == 'wind':
        d = dur or 8; t = tt(d); n = len(t)
        lfo = .55 + .45 * np.sin(2 * np.pi * .21 * t + 1) * np.sin(2 * np.pi * .07 * t)
        x = lp(noise(n), 700) * lfo + bp(noise(n), 900, 1800) * .25 * (lfo ** 3)
        return x * env_asr(n, 1.0, 1.5) * .22 * g
    if kind == 'march':
        d = dur or 5; n = int(d * SR); x = np.zeros(n)
        beat = .5
        for i in range(int(d / beat)):
            s = int(i * beat * SR); k = kick(95 if i % 2 == 0 else 120, 45, .6, 6) * (1 if i % 4 == 0 else .65)
            k = k + lp(noise(len(k)), 900) * env_ad(len(k), .001, .05) * .3
            x[s:s + len(k)] += k[:n - s]
        return x * .5 * g
    if kind == 'shine':
        d = 4.5; t = tt(d); n = len(t); x = np.zeros(n)
        for f in (293.7, 369.99, 440, 587.3, 880):  # D major choir-ish
            vib = 1 + .004 * np.sin(2 * np.pi * 5.2 * t + f)
            x += np.sin(2 * np.pi * np.cumsum(f * vib) / SR) * (1 if f < 600 else .5)
        for _ in range(25):
            s = int(RNG.random() * (d - .5) * SR); m = metal([2000 + RNG.random() * 4000], .4, 12) * .3; x[s:s + len(m)] += m
        return x * env_asr(n, 1.2, 1.8) * .09 * g
    if kind == 'land':
        n = int(1.5 * SR); x = kick(80, 35, 1.5, 3) * .7
        x += lp(noise(n), 400) * env_ad(n, .003, .4) * .4
        return x * g
    if kind == 'hum':
        d = 2.5; t = tt(d)
        x = (np.sin(2 * np.pi * 110 * t) + .5 * np.sin(2 * np.pi * 165 * t)) * (1 + .1 * np.sin(2 * np.pi * 3 * t))
        return x * env_asr(len(t), .5, 1) * .08 * g
    if kind == 'teleport':
        d = 1.6; n = int(d * SR)
        x = np.zeros(n); sw = sine_sweep(300, 2400, .45) * np.linspace(0, 1, int(.45 * SR)) * .4
        x[:len(sw)] += sw
        x += hp(noise(n), 800) * env_ad(n, .4, .6) * .5
        k = kick(120, 30, 1.2, 3); s = int(.42 * SR); x[s:s + len(k)] += k[:n - s] * 1.0
        return x * .7 * g
    if kind == 'shiphum':
        d = dur or 9; t = tt(d); n = len(t)
        x = np.sin(2 * np.pi * 46 * t) * .6 + np.sin(2 * np.pi * 92 * t) * .3 + lp(noise(n), 250) * .4
        return x * env_asr(n, 1, 1) * .16 * g
    if kind == 'punch':
        n = int(1.0 * SR); x = np.zeros(n)
        w = sfx('cut', 1.2); x[:len(w)] += w * .6
        k = sfx('impact', 1.0); s = int(.0 * SR); x[:len(k)] += k[:n]
        x += metal([640, 1530], 1.0, 6)[:n] * .25
        return x * g
    if kind == 'step':
        return (kick(80, 45, .4, 10) * .5 + metal([900, 2100], .4, 14) * .2) * g
    if kind == 'endhit':
        return (kick(70, 30, 2.5, 1.6) * .7 + lp(noise(int(2.5 * SR)), 150) * env_ad(int(2.5 * SR), .01, 1.6) * .3) * g
    # ---- layered fight sounds (v5) ----
    if kind == 'swish':  # fast blade/limb swing just before contact
        n = int(.22 * SR); e = np.sin(np.pi * np.linspace(0, 1, n)) ** 3
        sweep = np.linspace(0, 1, n)
        x = bp(noise(n), 900, 5500) * e * (.6 + .4 * sweep)
        return x * .35 * g
    if kind == 'crack':  # flesh/bone contact: sharp transient + knocky body
        n = int(.5 * SR); t = tt(.5)
        x = hp(noise(n), 1800) * env_ad(n, .0005, .025) * 1.2
        x += bp(noise(n), 500, 1600) * env_ad(n, .001, .06) * .9
        x += np.sin(2 * np.pi * 190 * t) * np.exp(-t * 28) * .8
        return np.tanh(x * 1.6) * .55 * g
    if kind == 'metalhit':  # weapon on weapon / shield: bright clash with a ringing tail
        n = int(1.4 * SR)
        x = hp(noise(n), 2500) * env_ad(n, .0005, .03) * 1.1 + metal([830, 1475, 2290, 3710, 5120], 1.4, 3.2) * .8
        x += kick(150, 70, 1.4, 14) * .6
        return x * .42 * g
    if kind == 'sub':  # the hit you feel: sub drop
        d = .9; t = tt(d)
        x = sine_sweep(75, 28, d) * np.exp(-t * 3.2) * np.clip(t / .004, 0, 1)
        return x * .9 * g
    if kind == 'stab':  # music stab locked to the hit: low brass-ish chord + taiko
        d = 1.3; t = tt(d); n = len(t)
        ch = sum(saw(f * (1 + dt), t) for f in (73.42, 110.0, 146.83, 174.61) for dt in (-.003, .003))
        y = lp(ch, 1400, 2) * np.exp(-t * 3.5) * np.clip(t / .006, 0, 1) * .16
        y += kick(120, 45, d, 5) * .8 + lp(noise(n), 900) * env_ad(n, .001, .08) * .3
        return np.tanh(y * 1.4) * .6 * g
    if kind == 'debris':  # gravel and chunks pattering down
        d = .9; n = int(d * SR); x = np.zeros(n)
        for i in range(22):
            s0 = int((.02 + RNG.random() ** 1.6 * .75) * SR); m = bp(noise(int(.03 * SR)), 1200, 6000) * env_ad(int(.03 * SR), .0005, .01)
            x[s0:s0 + len(m)] += m[:n - s0] * (.3 + RNG.random() * .7)
        return x * .3 * g
    if kind == 'bodyfall':
        n = int(1.0 * SR)
        x = kick(85, 38, 1.0, 7) * .9 + lp(noise(n), 700) * env_ad(n, .002, .25) * .5 + bp(noise(n), 1500, 5000) * env_ad(n, .05, .3) * .15
        return x * .6 * g
    if kind == 'crowdswell':
        d = 1.8; t = tt(d); n = len(t)
        x = bp(noise(n), 300, 2600) * (np.clip(t / .25, 0, 1) * np.exp(-np.maximum(0, t - .35) * 1.6))
        x += bp(noise(n), 2500, 5000) * np.clip(t / .2, 0, 1) * np.exp(-t * 3) * .3  # whistles / screams
        return x * .45 * g
    if kind == 'roll':  # accelerating drum roll into a big hit
        d = dur or .5; n = int(d * SR); x = np.zeros(n); tpos = 0.0; i = 0
        while tpos < d:
            k = tpos / d; s0 = int(tpos * SR); hit = kick(130, 60, .25, 14) * (.35 + .65 * k)
            x[s0:s0 + len(hit)] += hit[:n - s0]; tpos += lerp_(.11, .035, k); i += 1
        return x * .55 * g
    if kind == 'growl':  # Angron: a guttural, rasping growl swelling into a roar
        d = dur or 1.4; t = tt(d); n = len(t)
        f0 = 58 + 30 * np.clip(t / (d * .6), 0, 1) ** 1.5                      # pitch climbs as it builds
        ph = 2 * np.pi * np.cumsum(f0) / SR
        rasp = 1 + .7 * np.sign(np.sin(2 * np.pi * np.cumsum(28 + 9 * np.sin(t * 7)) / SR))  # vocal-fold flutter
        body = sum(np.sin(ph * h) / h for h in range(1, 14)) * rasp
        breath = bp(noise(n), 300, 1800) * (.5 + .5 * rasp)
        x = lp(body, 900, 2) * .55 + breath * .35
        for fc, bw in ((520, 160), (900, 220), (2300, 500)):                       # a throat: formant resonances
            x += bp(body + breath, fc - bw, fc + bw) * .35
        x = np.tanh(x * 2.2) * env_asr(n, .09, .45) * (.75 + .25 * np.clip(t / (d * .6), 0, 1))
        return lp(x, 4200) * .42 * g
    if kind == 'tinnitus':  # high whine in the skull: two close tones beating
        d = dur or 3.0; t = tt(d); n = len(t)
        x = np.sin(2 * np.pi * 7150 * t) + .7 * np.sin(2 * np.pi * 7310 * t) + .25 * np.sin(2 * np.pi * 3575 * t)
        return x * env_asr(n, .6, .9) * .028 * g
    if kind == 'ragedrone':  # sub swell under the rage: the blood in his ears
        d = dur or 3.0; t = tt(d); n = len(t)
        x = saw(38, t) + saw(38.6, t) + .6 * np.sin(2 * np.pi * 76 * t)
        x = lp(x, 160, 4) * (1 + .5 * np.sin(2 * np.pi * 2.2 * t))
        return np.tanh(x * 1.6) * env_asr(n, d * .35, .5) * .32 * g
    # ---- gore (v23) ----
    if kind == 'gore':  # axe biting into a body: wet thud, crunch of bone, a short splatter
        n = int(.6 * SR); x = kick(110, 45, .5, 10)[:n] * .7
        x = np.pad(x, (0, n - len(x))); cr = bp(noise(n), 1200, 5000) * env_ad(n, .001, .06) * .6
        sp = bp(noise(n), 400, 2500) * env_ad(n, .02, .25) * .35
        return (x + cr + sp) * g
    if kind == 'spurt':  # one pulse of the fountain: a soft wet hiss
        n = int(.3 * SR); t = tt(.3)
        return bp(noise(n), 700, 3500) * env_ad(n, .015, .16) * (.7 + .3 * np.sin(2 * np.pi * 30 * t)) * .3 * g
    if kind == 'rip':  # the axe torn out: a sucking tear, then the blade scraping free
        n = int(.55 * SR); t = tt(.55)
        tear = bp(noise(n), 300, 1800) * env_asr(n, .12, .1) * np.clip(t / .25, 0, 1) * .55
        scrape = metal([1900, 2850, 4100], .35, 12, .4); x = tear.copy(); s0 = int(.22 * SR); x[s0:s0 + len(scrape)] += scrape[:n - s0] * .5
        th = kick(80, 40, .3, 12) * .4; x[s0:s0 + len(th)] += th[:n - s0]
        return x * g
    # ---- foley (v21) ----
    if kind == 'boo':  # crowd turning on him: a low, falling murmur of disapproval
        d = dur or 1.8; n = int(d * SR); t = tt(d)
        base = bp(noise(n), 180, 700) * (1 + .5 * np.sin(2 * np.pi * 3.1 * t))
        return base * env_asr(n, .25, .7) * np.linspace(1, .6, n) * .22 * g
    if kind == 'foot':  # bare/booted footfall on sand or stone: soft thud plus grit
        n = int(.28 * SR)
        return (kick(95, 50, .28, 16) * .45 + bp(noise(n), 900, 4200) * env_ad(n, .001, .05) * .3) * g
    if kind == 'rattle':  # shackle chain jingle: a few loose link clinks in quick succession
        n = int(.5 * SR); x = np.zeros(n); r = np.random.default_rng(int(g * 1000) % 97 + 11)
        for i in range(5):
            s0 = int((i * .045 + r.random() * .03) * SR); m = metal([2200 + r.random() * 900, 3900 + r.random() * 1400], .2, 30, .5)
            x[s0:s0 + len(m)] += m[:n - s0] * (1 - i * .15)
        return hp(x, 900) * .5 * g
    if kind == 'creak':  # chain links grinding under load: slow-beating rasp
        d = dur or 1.0; t = tt(d); n = len(t)
        rasp = bp(noise(n), 500, 1800) * (.5 + .5 * np.sign(np.sin(2 * np.pi * (7 + 5 * t / d) * t)))
        groan = np.sin(2 * np.pi * (180 + 40 * np.sin(2 * np.pi * .7 * t)) * t) * .7  # the low groan carries it under the voice
        return (rasp + groan) * env_asr(n, .15, .2) * .22 * g
    if kind == 'cloth':  # cape snapping in the air: a flutter of filtered noise
        n = int(.45 * SR); t = tt(.45)
        fl = .55 + .45 * np.sin(2 * np.pi * 23 * t)
        return bp(noise(n), 300, 2200) * env_ad(n, .02, .18) * fl * .5 * g
    if kind == 'sting':  # caption stinger: short reversed swell into a soft low tom and a glint
        pre = int(.25 * SR); n = pre + int(.9 * SR); x = np.zeros(n)
        x[:pre] = hp(noise(pre), 2500) * np.linspace(0, 1, pre) ** 3 * .25
        tom = kick(130, 72, .6, 9); x[pre:pre + len(tom)] += tom * .55
        gl = metal([1760, 2637, 3520], .9, 7, .4); x[pre:pre + len(gl)] += gl[:n - pre] * .22
        return x * g
    # ---- score (v21): Angron's motif and the Emperor's choir ----
    if kind in ('motif', 'motiffrag'):  # low brass: D - A - Bb (the minor second is the menace), timpani under the first note
        notes = [(D2, 0, .42), (A2, .42, .34), (Bb2, .76, 1.1)] if kind == 'motif' else [(A2, 0, .3), (Bb2, .3, .9)]
        d = max(a + b for _, a, b in notes) + .6; x = np.zeros(int(d * SR))
        for f, t0, nd in notes:
            b = brass(f, nd + .35) + brass(f * 2, nd + .35) * .35
            s0 = int(t0 * SR); x[s0:s0 + len(b)] += b[:len(x) - s0]
        tim = kick(92, 46, 1.4, 3.2) * .5; x[:len(tim)] += tim[:len(x)]
        return x * g
    if kind == 'choir':  # 'aah' voices on D major, swelling in
        return choir([D3, 185.0, A3, D4], dur or 4.0) * g
    if kind == 'choiro':  # open fifth, no third: sits over the D-minor loss pad without clashing
        return choir([D3, A3, D4, A3 * 2], dur or 3.0) * g
    raise ValueError(kind)


def brass(f, d, lvl=.11):
    t = tt(d); n = len(t)
    x = saw(f * .997, t) + saw(f * 1.003, t) * .8 + saw(f * 2, t) * .2
    e = env_asr(n, .05, .25)
    bite = np.clip(env_ad(n, .04, .5, 3.0) * 1.2, 0, 1)  # brightness opens on the attack, closes as the note sustains
    return (lp(x, 520) * (1 - bite) + lp(x, 1900) * bite) * e * lvl


def choir(freqs, d, lvl=.2):
    t = tt(d); src = np.zeros(len(t))
    for f in freqs:
        for v in range(3):
            vib = 1 + .006 * np.sin(2 * np.pi * (5.1 + v * .37) * t + v * 1.7)
            src += signal.sawtooth(2 * np.pi * np.cumsum(f * (1 + (v - 1) * .0045) * vib) / SR)
    y = bp(src, 620, 860) + bp(src, 990, 1200) * .6 + bp(src, 2300, 2650) * .22  # formants of an open 'ah'
    return y * env_asr(len(t), min(1.4, d * .4), min(1.2, d * .35)) * lvl


# ---------------- music ----------------
def pad(freqs, d, a=1.0, r=1.0, cut=900, lvl=.06, detune=.004):
    t = tt(d); n = len(t); x = np.zeros(n)
    for f in freqs:
        for dt in (-detune, 0, detune):
            x += saw(f * (1 + dt), t + RNG.random())
    return lp(x, cut) * env_asr(n, a, r) * lvl / len(freqs)


def drone(f, d, lvl=.08, cut=300):
    t = tt(d)
    x = saw(f, t) + saw(f * 1.5, t) * .5 + np.sin(2 * np.pi * f / 2 * t) * 1.5
    return lp(x, cut) * env_asr(len(t), .8, .8) * lvl


def taiko_pattern(d, beat, pattern, lvl=.5, f0=110):
    n = int(d * SR); x = np.zeros(n); bar = beat * 4; i = 0
    while True:
        for pos, acc in pattern:
            s = int((i * bar + pos * beat) * SR)
            if s >= n: return x
            k = kick(f0 * (1.1 if acc < .8 else 1), 45, .7, 6) * acc
            k = k + lp(noise(len(k)), 1200) * env_ad(len(k), .001, .04) * .25 * acc
            x[s:s + len(k)] += k[:n - s] * lvl
        i += 1


D2, F2, A2 = 73.42, 87.31, 110.0
D3, F3, A3, C4, D4, E4, G3, Bb2, G2 = 146.83, 174.61, 220.0, 261.63, 293.66, 329.63, 196.0, 116.54, 98.0


def section(m, d):
    if m == 'alarm':
        return drone(D2, d, .07) + taiko_pattern(d, .5, [(0, 1)], .25, 70)
    if m == 'slider':
        x = drone(D2, d, .07)
        t = tt(d); pulse = np.sin(2 * np.pi * D3 * t) * (np.exp(-((t * 4) % 1) * 9)) * .05
        return x + lp(pulse, 1200)
    if m == 'planet':
        return drone(D2, d, .06) + pad([D3, F3, A3], d, 1.5, 1.2, 700, .07)
    if m == 'story':
        return drone(D2, d, .06) + pad([D3, F3, A3, C4], d, .8, 1, 800, .06) + taiko_pattern(d, .75, [(0, .9), (2, .6)], .35, 90)
    if m == 'arena':
        return drone(D2, d, .07) + taiko_pattern(d, .3, [(0, .8), (2, .6)], .22, 95) + pad([D3, A3], d, .3, .5, 600, .05)
    if m == 'nails':
        t = tt(d); x = drone(D2 / 2, d, .1, 250) * (0.7 + .3 * np.sin(2 * np.pi * 4 * t))
        return x + pad([D3, 155.56], d, .3, .5, 900, .05)  # minor second rub
    if m == 'pain':
        t = tt(d); x = drone(D2, d, .09, 400) * (1 + t / d)
        cluster = sum(np.sin(2 * np.pi * f * t) for f in (587.3, 622.3, 659.3)) * .012 * (t / d)
        return np.tanh(x * 2) * .6 + cluster
    if m == 'order':  # the kill order: slow war drum under a minor rub, tightening
        t = tt(d); x = drone(D2, d, .08, 280) * (.8 + .2 * np.sin(2 * np.pi * 2 * t))
        return x + taiko_pattern(d, .6, [(0, .9), (3, .5)], .3, 70) + pad([D3, F3, 155.56], d, .4, .5, 700, .05)
    if m == 'memory':  # the cell: a warm music-box arpeggio over a soft major pad
        t = tt(d); box = np.zeros(len(t)); notes = [587.3, 740.0, 880.0, 740.0, 1174.7, 880.0, 740.0, 587.3]
        for i in range(int(d / .3) + 1):
            s0 = int((.05 + i * .3) * SR); f = notes[i % len(notes)]; L = tt(1.2)
            nb = (np.sin(2 * np.pi * f * L) + .3 * np.sin(2 * np.pi * f * 3 * L)) * np.exp(-L * 4) * .07
            box[s0:s0 + len(nb)] += nb[:max(0, len(t) - s0)]
        return box + pad([D3, 185.0, A3], d, .3, .5, 1100, .06)
    if m == 'frenzy':
        t = tt(d); x = np.tanh(drone(D2, d, .12, 500) * 3) * .5
        return x + taiko_pattern(d, .18, [(0, 1), (1, .7), (2, .9), (3, .7)], .45, 90)
    if m == 'revolt':
        return drone(D2, d, .08) + taiko_pattern(d, .25, [(0, 1), (1, .7), (2, .9), (2.5, .6), (3, .8), (3.5, .7)], .45, 110) + pad([D3, F3, A3], d, .3, .6, 1200, .07)
    if m == 'snow':
        return pad([D3, F3, A3, E4], d, 1.5, 1, 1400, .06) + drone(D2, d, .04)
    if m == 'army':
        return pad([D3, F3, Bb2 * 2], d, .5, .8, 900, .06) + drone(D2, d, .07)
    if m == 'emperor':
        t = tt(d); x = pad([D3, 185.0, A3, D4], d, 1.5, 1.2, 1600, .07)
        return x + drone(D2, d, .04)
    if m == 'loss':
        x = pad([D3, F3, A3], d / 2, .6, .8, 900, .07)
        y = pad([Bb2, D3, F3], d / 2, .6, .8, 900, .07)
        out = np.concatenate([x, y])[:int(d * SR)]
        # slow falling melody
        t = tt(d); mel = np.zeros(len(t))
        for i, f in enumerate([440, 392, 349.2, 329.6, 293.7]):
            s = int((.3 + i * d / 5.5) * SR); m = np.sin(2 * np.pi * f * tt(1.6)) * np.exp(-tt(1.6) * 2.2) * .06
            mel[s:s + len(m)] += m[:len(t) - s]
        return np.pad(out, (0, len(t) - len(out))) + mel + drone(D2, d, .05)
    if m == 'ship':
        return drone(D2 / 2, d, .07, 220) + taiko_pattern(d, .5, [(0, .8), (2, .6), (2.5, .4)], .3, 80)
    if m == 'legion':
        return drone(D2, d, .08) + taiko_pattern(d, .25, [(0, 1), (2, .8), (3, .6), (3.5, .6)], .45, 100) + pad([D3, F3, A3, D4], d, .3, .8, 1500, .07)
    if m == 'end':
        return pad([D3, F3, A3], d, .4, 3.5, 800, .06) + drone(D2, d, .05)
    raise ValueError(m)


def place(buf, x, t, gain=1.0, pan=0.0):
    s = int(t * SR)
    if s >= len(buf) or s + len(x) <= 0: return
    if s < 0: x = x[-s:]; s = 0
    x = x[:len(buf) - s]
    l, r = np.cos((pan + 1) * np.pi / 4), np.sin((pan + 1) * np.pi / 4)
    buf[s:s + len(x), 0] += x * gain * l * 1.414
    buf[s:s + len(x), 1] += x * gain * r * 1.414


def load_vo():
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", str(ROOT / "assets/vo_angron.mp3"), "-ac", "1", "-ar", str(SR),
                          "-f", "f32le", "-"], capture_output=True, check=True).stdout
    return np.frombuffer(raw, dtype=np.float32).astype(np.float64)


SCORE = {'motif', 'motiffrag', 'choir', 'choiro'}
SUSTAINED = {'boo', 'crowd', 'cheer', 'roar', 'charge', 'drill', 'wind', 'march', 'shiphum', 'hum', 'shine', 'gate', 'crowdswell'}


def db(x):
    return 20 * np.log10(np.sqrt(np.mean(x ** 2)) + 1e-9)


def compress(x, thr_db=-24, ratio=3.0, att=.005, rel=.15):
    """Feed-forward RMS compressor on a mono signal."""
    a, r = np.exp(-1 / (att * SR)), np.exp(-1 / (rel * SR))
    p = x ** 2
    # one-pole attack/release follower (vectorised approx: two passes of lfilter)
    env = signal.lfilter([1 - r], [1, -r], p)
    env = np.maximum(env, signal.lfilter([1 - a], [1, -a], p))
    lvl = 10 * np.log10(env + 1e-12)
    over = np.maximum(0, lvl - thr_db)
    return x * 10 ** (-over * (1 - 1 / ratio) / 20)


def main():
    import os
    info = json.load(open(ROOT / "build/cues.json"))
    tl = json.load(open(ROOT / "build/timeline.json"))
    dur = info["duration"]; n = int(dur * SR) + SR
    music = np.zeros((n, 2)); fx = np.zeros((n, 2)); amb = np.zeros((n, 2)); vo = np.zeros(n)
    score = np.zeros((n, 2))  # featured themes (motif, choir): ducked less than the bed

    # music sections with short crossfades
    for sec in info["music"]:
        d = sec["t1"] - sec["t0"] + .6
        x = section(sec["m"], d)
        fade = env_asr(len(x), .3, .6)
        st = np.stack([x, np.roll(x, 240)], 1) * fade[:, None]  # tiny stereo offset
        s = max(0, int((sec["t0"] - .3) * SR))
        e = min(n, s + len(st)); music[s:e] += st[:e - s]

    # sfx: hits stay on top, sustained beds are ducked with the music
    pans = {'tick': 0, 'chain': -.3, 'clink': .1, 'punch': .25, 'step': .3, 'motif': 0, 'motiffrag': 0, 'choir': 0, 'choiro': 0, 'sting': 0}
    gaps = []
    for c in info["cues"]:
        if c["type"] == 'gap':
            gaps.append((c["t"], c.get("dur", .2))); continue
        x = sfx(c["type"], c.get("g", 1.0), c.get("dur"))
        bus = score if c["type"] in SCORE else amb if c["type"] in SUSTAINED else fx
        place(bus, x, c["t"], 1.0, pans.get(c["type"], (RNG.random() - .5) * .3))

    # voiceover: level each sentence to a common loudness, then compress
    src = load_vo()
    vo_active = np.zeros(n)
    for c in tl["clips"]:
        a, b = int(c["src_in"] * SR), int(c["src_out"] * SR)
        clip = src[a:b].copy()
        f = min(len(clip) // 4, int(.012 * SR)); clip[:f] *= np.linspace(0, 1, f); clip[-f:] *= np.linspace(1, 0, f)
        speech = clip[np.abs(clip) > .01]
        g = 10 ** (np.clip(-20 - db(speech if len(speech) > SR // 10 else clip), -4, 9) / 20)
        s = int(c["t"] * SR); e = min(n, s + len(clip))
        vo[s:e] += clip[:e - s] * g; vo_active[s:e] = 1
    vo = compress(hp(vo, 70), -22, 3.0)
    vo *= 10 ** ((-18 - db(vo[vo_active > 0])) / 20)

    # pre-impact silence: the bed drops out for a beat before the heaviest blows
    gap_env = np.ones(n)
    for (g0, gd) in gaps:
        a0, a1 = int(g0 * SR), int((g0 + gd) * SR); r = int(.02 * SR)
        gap_env[a0:a1] = np.minimum(gap_env[a0:a1], .06)
        gap_env[max(0, a0 - r):a0] = np.minimum(gap_env[max(0, a0 - r):a0], np.linspace(1, .06, min(r, a0)))
    music *= gap_env[:, None]; amb *= gap_env[:, None]; score *= gap_env[:, None]

    # sidechain-style ducking from the voice activity (smoothed, with lookahead)
    w = int(.25 * SR)
    duck = np.convolve(vo_active, np.ones(w) / w, mode='same')
    duck = np.clip(duck * 1.6, 0, 1)
    music *= (1 - .72 * duck)[:, None]      # about -11 dB under speech
    music += score * (1 - .45 * duck)[:, None]  # the themes only dip about -5 dB
    amb *= (1 - .6 * duck)[:, None]         # about -8 dB
    fx *= (1 - .3 * duck)[:, None]          # hits keep their punch
    # carve the speech band (300 Hz - 4 kHz) out of the hits while the voice talks;
    # lows and highs stay, so slams still land but the words read through
    lo = np.stack([lp(fx[:, i], 300, 4) for i in range(2)], 1)
    hi = np.stack([hp(fx[:, i], 4000, 4) for i in range(2)], 1)
    fx = lo + hi + (fx - lo - hi) * (1 - .5 * duck)[:, None]

    # reverb sends
    ir = reverb_ir()
    def verb(x, amt):
        out = np.stack([signal.fftconvolve(x[:, 0], ir[:, 0])[:n], signal.fftconvolve(x[:, 1], ir[:, 1])[:n]], 1)
        return x + out * amt
    music = verb(music, .35); fx = verb(fx + amb, .22)
    vo_st = np.stack([vo, vo], 1)
    vo_st += np.stack([signal.fftconvolve(vo, ir[:, 0])[:n], signal.fftconvolve(vo, ir[:, 1])[:n]], 1) * .06

    music *= .5; fx *= .42
    # master: widen the score a touch (mid/side), sum, then glue the bus with a slow stereo-linked compressor
    mid, side = (music[:, 0] + music[:, 1]) / 2, (music[:, 0] - music[:, 1]) / 2
    music = np.stack([mid + side * 1.3, mid - side * 1.3], 1)
    mix = music + fx + vo_st
    mono = mix.mean(1)
    glue = compress(mono, -20, 1.8, .02, .3) / np.where(np.abs(mono) < 1e-9, 1e-9, mono)
    glue = np.clip(np.nan_to_num(glue, nan=1.0), 0, 1)
    glue = signal.lfilter([1 - np.exp(-1 / (.01 * SR))], [1, -np.exp(-1 / (.01 * SR))], glue)  # smooth the gain curve
    mix *= glue[:, None]
    mix = hp(mix.T, 28).T + hp(mix.T, 9000).T * .19  # clear sub rumble, a little air on top
    if os.environ.get('STEMS'):
        np.savez(ROOT / 'build/stems.npz', music=music, fx=fx, vo=vo_st)
    mix = np.tanh(mix * 1.3) / 1.3
    mix = mix[:int(dur * SR)]
    tail = int(1.5 * SR); mix[-tail:] *= np.linspace(1, 0, tail)[:, None]
    mix /= max(1e-6, np.abs(mix).max()) / .95
    raw = (mix * 32767).astype(np.int16)
    tmp = ROOT / "build/mix_raw.wav"
    import wave
    with wave.open(str(tmp), 'wb') as w:
        w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes(raw.tobytes())
    # two-pass loudness: measure, then normalise linearly (no pumping) to -14 LUFS with a -1 dBTP ceiling
    import json as _json
    meas = subprocess.run(["ffmpeg", "-hide_banner", "-i", str(tmp), "-af", "loudnorm=I=-14:TP=-1.0:LRA=11:print_format=json", "-f", "null", "-"],
                          capture_output=True, text=True).stderr
    m = _json.loads(meas[meas.rindex('{'):meas.rindex('}') + 1])
    af = (f"loudnorm=I=-14:TP=-1.0:LRA=11:linear=true:measured_I={m['input_i']}:measured_TP={m['input_tp']}:"
          f"measured_LRA={m['input_lra']}:measured_thresh={m['input_thresh']}:offset={m['target_offset']}")
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(tmp), "-af", af, "-ar", str(SR), str(ROOT / "build/mix.wav")], check=True)
    tmp.unlink()
    print("wrote build/mix.wav", round(dur, 2), "s")


if __name__ == "__main__":
    main()
