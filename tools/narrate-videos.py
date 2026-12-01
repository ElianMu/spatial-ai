import subprocess, json, sys, os, wave
# Adds a synthetic English voice to the two course videos, reading the on-screen captions.
# Usage: python3 tools/narrate-videos.py manual|demo <work-dir> <voice.onnx>
#   pip install piper-tts; voice: en-us-lessac-medium from github.com/rhasspy/piper/releases (v0.0.2)
# Reads the silent recordings in media/tower/*.mp4 and writes narrated copies to <work-dir>.
# Run it once, straight after record-tower.cjs: the caption start times below were measured on that recording.
# Where speech is longer than a caption's slot, the last frame is held so voice and picture stay in step.
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
D = os.path.join(sys.argv[2], '')
VOICE = sys.argv[3]
MEDIA = os.path.join(ROOT, 'media', 'tower', '')

def clean(t):
    return (t.replace('→', 'to').replace('×', 'times').replace('façade', 'facade').replace('’', "'")
             .replace('“', '').replace('”', '').replace('3,900', 'three thousand nine hundred').replace('20 ', 'twenty ')
             .replace('JSON', 'Jason').replace('40-storey', 'forty-storey').replace('40 plans', 'forty plans').replace('90 s', 'ninety seconds')
             .replace('30 minutes', 'thirty minutes').replace('10 epochs', 'ten epochs').replace('6 variants', 'six variants'))

def tts(text, out):
    subprocess.run(['python3', '-m', 'piper', '-m', VOICE, '-f', out, '--length_scale', '0.95', '--sentence_silence', '0.25'], input=clean(text).encode(), check=True, capture_output=True)
    with wave.open(out) as w: return w.getnframes() / w.getframerate()

def build(name, starts, end, texts, extras=()):
    src = MEDIA + name + '.mp4'
    segs = []
    for i, t in enumerate(texts):
        a = 0.0 if i == 0 else starts[i]
        b = starts[i + 1] if i + 1 < len(starts) else end
        lead = starts[0] + 0.2 if i == 0 else 0.25
        wav = D + f'{name}-{i:02d}.wav'
        d = tts(t, wav)
        need = lead + d + 0.35
        extra = max(0.0, need - (b - a))
        segs.append((a, b, wav, lead, extra))
        print(f'{name} {i:2d} {a:6.1f}-{b:6.1f} slot {b-a:5.1f} speech {d:5.1f} freeze {extra:4.1f}')
    inputs = ['-i', src]
    for s in segs: inputs += ['-i', s[2]]
    fc = []
    for i, (a, b, wav, lead, extra) in enumerate(segs):
        fc.append(f'[0:v]trim=start={a}:end={b},setpts=PTS-STARTPTS,tpad=stop_mode=clone:stop_duration={extra:.2f}[v{i}]')
        L = (b - a) + extra
        fc.append(f'[{i+1}:a]aresample=44100,aformat=channel_layouts=mono,adelay={int(lead*1000)},apad,atrim=0:{L:.3f},asetpts=PTS-STARTPTS[a{i}]')
    fc.append(''.join(f'[v{i}][a{i}]' for i in range(len(segs))) + f'concat=n={len(segs)}:v=1:a=1[v][a0]')
    k = len(segs) + 1; mix = ['[a0]']
    for j, (t, txt) in enumerate(extras):
        wav = D + f'{name}-x{j}.wav'; d = tts(txt, wav)
        shift = sum(s[4] for s in segs if s[0] < t)
        inputs += ['-i', wav]
        fc.append(f'[{k}:a]aresample=44100,aformat=channel_layouts=mono,adelay={int((t+shift)*1000)}[x{j}]'); mix.append(f'[x{j}]'); k += 1
        print(f'extra {j} at {t+shift:.1f} speech {d:.1f}')
    fc.append(''.join(mix) + f'amix=inputs={len(mix)}:duration=first:normalize=0[a]')
    out = D + name + '.mp4'
    subprocess.run(['ffmpeg', '-y', '-v', 'error'] + inputs + ['-filter_complex', ';'.join(fc), '-map', '[v]', '-map', '[a]', '-c:v', 'libx264', '-crf', '20', '-preset', 'medium', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '128k', '-movflags', '+faststart', out], check=True)
    print(out)

src = open(os.path.join(ROOT, 'tools', 'record-tower.cjs')).read()
import re
caps = [c for c in re.findall(r"caption\(p,'((?:[^'\\]|\\.)*)'\)", src) if c]
man, demo = caps[:18], caps[18:]
assert len(man) == 18 and len(demo) == 5, (len(man), len(demo))
which = sys.argv[1]
if which == 'manual':
    build('instruction-manual', [1.8, 6.8, 12.4, 19.0, 34.2, 40.6, 48.6, 56.6, 68.8, 75.2, 83.2, 92.8, 106.8, 115.2, 144.6, 148.0, 160.6, 181.0], 185.96, man)
else:
    build('demo-evolution', [1.6, 9.0, 33.8, 95.0, 109.2], 121.68, demo, [
        (17.0, 'Each option runs for thirty simulated minutes. The one with the better score is kept, and two new variants are bred from it.'),
        (47.0, 'The chart shows the best score of each epoch, and the spread of its six variants.'),
        (70.0, 'Every change that improved the score is written to the log below the chart.')])
