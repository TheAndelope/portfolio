# remote photoplethysmography for deepfake detection

A real face reflects light slightly differently as blood pumps through it. A
generated face does not. If you can recover that signal from ordinary video,
you get a deepfake detector that does not care which generator made the fake.

## how it works

1. Track face regions across frames and pull the per-frame mean RGB.
2. Bandpass filter to the plausible heart-rate range.
3. Look for a consistent peak in the frequency domain.
4. Score the clip on how strongly that peak holds up over time.

The per-frame maths is embarrassingly parallel, so the heavy lifting moved onto
the GPU with `cupy` — which is what made it fast enough to run over a whole
dataset rather than a handful of clips.

![the poster we presented](/thumbnails/heartbeat.png)

## what I would do differently

Compression is the enemy here: the pulse signal lives in very small changes in
pixel intensity, and aggressive video codecs throw exactly that away. A second
pass would spend its time on making the signal survive re-encoding rather than
on the detector itself.

[Read the full poster](https://andyduong.dev/images/poster.pdf)
