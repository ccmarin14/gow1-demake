"""Splits the approved drawing of the Hydra (`scripts/hydra_design/reference.txt`) in the layers that move (D-74).

Usage: python3 scripts/hydra_anim/split.py <reference.jpg>

Every pixel that is seen in the drawing is taken from it as it is. The picture and the hand traced outlines are only used
for what the drawing hides: the neck under the head and below the screen, and the root of the fins. The layers in
`layers/` are what `skin.py` moves; put back together at rest they are the drawing again (`build.py --check`).
"""
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / "hydra_design"))
import pixels  # noqa: E402

pixels.H = H = 340
from pixels import Art, U, W, border, line, poly, setT, spline  # noqa: E402
from PIL import Image, ImageFilter  # noqa: E402
import trace_parts as t  # noqa: E402

FIN = ((62, "g"), (92, "f"), (999, "h"))
SKIN = ((42, "a"), (76, "b"), (999, "e"))
BELLY = ((64, "D"), (84, "M"), (999, "S"))
OUTLINE = "o"


def main(path: str) -> None:
    light = Image.open(path).convert("RGB").crop((0, 440, 360, 1070)).convert("L").filter(ImageFilter.GaussianBlur(1.3)).load()
    setT(0.19, 30, -6)

    def ramp(art: Art, mask, steps) -> None:
        for q in mask:
            x, y = U(q)
            v = light[max(0, min(359, int(x / 3))), max(0, min(629, int(y / 3)))]
            art.fill({q}, next(letter for limit, letter in steps if v < limit))

    drawing = {(W - 1 - x, y): c for y, row in enumerate((HERE.parent / "hydra_design/reference.txt").read_text().split("\n"))
               for x, c in enumerate(row) if c != "."}
    skull, jaw, mouth = poly(t.SKULL), poly(t.JAW), poly(t.MOUTH)
    horns, crest = [poly(p) for p in (t.HORN1, t.HORN2, t.HORN3)], [poly(p) for p in t.CREST]
    body = poly([(x, y, 1) for x, y in spline(t.BACK, False) + spline(t.FRONT, False)[::-1]])
    belly = poly([(x, y, 1) for x, y in spline(t.DIVIDE, False) + spline(t.FRONT, False)[::-1]]) & body

    head = skull | jaw | mouth | set().union(*horns, *crest)
    rim = set().union(*(border(m) for m in (jaw, *horns))) | {q for m in (skull, mouth, *crest) for q in border(m) if q not in body}
    head |= {q for q in rim if drawing.get(q) == OUTLINE}
    # the teeth stand out of the mouth
    head |= {q for q in drawing if drawing[q] == "t"} | {q for q in border({q for q in drawing if drawing[q] == "t"}) if drawing.get(q) == OUTLINE and q not in body}
    layers = {"head": {q: drawing[q] for q in head if q in drawing}}

    neck = Art({})
    ramp(neck, body, SKIN)
    # light of another head of the picture, and of the brow over the root of the neck
    for q in body:
        x, y = U(q)
        if x < 230 and 690 < y < 960 and neck.p[q] in "eb" and x < 150 + max(0, y - 760) * 0.6:
            neck.p[q] = "a"
        if x > 455:
            neck.p[q] = "a" if y > 330 or neck.p[q] == "a" else "b"
    ramp(neck, belly, BELLY)
    for scute in t.SCUTES:
        neck.fill(line(scute), "c", belly)
    neck.fill({(x, y) for x, y in belly if any((x + a, y + b) in body - belly for a, b in ((1, 0), (-1, 0), (0, 1), (0, -1)))}, "a")
    neck.clean("oa", 14)
    fins = [poly(p) for p in t.FINS]
    for q in body:
        if q in drawing and q not in head and drawing[q] != OUTLINE:
            neck.p[q] = drawing[q]
    layers["neck"] = {q: c for q, c in neck.p.items() if q in body}

    for i, mask in enumerate(fins):
        fin = Art({})
        ramp(fin, mask, FIN)
        hidden = body | border(body) | head | set().union(*fins[i + 1:], *(border(m) for m in fins[i + 1:]))
        for q in mask:
            if q in drawing and q not in hidden:
                fin.p[q] = drawing[q]
        # the root goes on into the neck, so that no gap opens when it bends
        grown = set(mask)
        for _ in range(9):
            for q in border(grown) & (body | border(body)):
                near = [fin.p[n] for n in ((q[0] + 1, q[1]), (q[0] - 1, q[1]), (q[0], q[1] + 1), (q[0], q[1] - 1)) if n in fin.p and fin.p[n] != OUTLINE]
                fin.p[q] = near[0] if near and "g" not in near else "g"
            grown = set(fin.p)
        layers[f"fin{i}"] = fin.p
    for name, art in layers.items():
        rows = ["".join(art.get((W - 1 - x, y), ".") for x in range(W)) for y in range(H)]
        (HERE / "layers" / f"{name}.txt").write_text("\n".join(rows) + "\n")
        print(name, len(art))


main(sys.argv[1])
