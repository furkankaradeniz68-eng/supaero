#!/usr/bin/env python3
"""Titelbild für einen Blogartikel mit kie.ai erzeugen und als img/blog/<name>.webp speichern.

  python3 scripts/blog-titelbild.py --name ptfe-bremsleitung --prompt "..." --ref Produktbilder/web/S710.webp
  python3 scripts/blog-titelbild.py --name ptfe-bremsleitung --task-id <id>   # fertigen Auftrag nur abholen (kostenlos)
  python3 scripts/blog-titelbild.py --check                                   # Schlüssel und Guthaben prüfen (kostenlos)

Der Schlüssel kommt aus der Umgebungsvariable KIE_API_KEY und gehört nie in dieses (öffentliche) Repository.
Braucht Pillow: pip install pillow
"""
import argparse
import re
import sys
import tempfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
sys.dont_write_bytecode = True
import kie  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
RULES = (" Photorealistic editorial photograph, natural colours, soft light, technically correct parts."
         " Plain unmarked surfaces: any engraved lettering of the reference images is removed."
         " Absolutely no text, no letters, no numbers, no logos, no brand names, no stickers, no people, no hands.")


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--name")
    p.add_argument("--prompt")
    p.add_argument("--ref", action="append", default=[], help="eigenes Produktbild als Vorlage (bis zu 4)")
    p.add_argument("--task-id")
    p.add_argument("--check", action="store_true")
    a = p.parse_args()

    if a.check:
        return kie.cmd_credits(None)
    if not a.name or not re.fullmatch(r"[a-z0-9]+(-[a-z0-9]+)*", a.name):
        kie.die("--name fehlt oder ist ungültig (nur a-z, 0-9 und Bindestriche)")
    if not a.prompt and not a.task_id:
        kie.die("--prompt oder --task-id angeben")
    try:
        from PIL import Image
    except ImportError:
        kie.die("Pillow fehlt: pip install pillow")

    with tempfile.TemporaryDirectory() as tmp:
        task_id = a.task_id
        if not task_id:
            urls = []
            for i, ref in enumerate(a.ref[:4]):
                im = Image.open(ref).convert("RGBA")
                flat = Image.new("RGB", im.size, "white")
                flat.paste(im, (0, 0), im)
                path = Path(tmp) / f"ref{i}.png"
                flat.save(path)
                urls.append(kie.upload(path))
            inp = {"prompt": a.prompt.strip() + RULES, "aspect_ratio": "16:9", "resolution": "2K", "output_format": "png"}
            if urls:
                inp["image_input"] = urls
            data = kie.check(kie.request("POST", f"{kie.API}/api/v1/jobs/createTask",
                                         {"model": "nano-banana-pro", "input": inp}), "Create task")
            task_id = data["taskId"]
            kie.log(f"Task {task_id}")
        data = kie.wait(task_id, 480)
        im = Image.open(kie.download(kie.result_urls(data)[:1], tmp, a.name)[0]).convert("RGB")
        w, h = im.size
        nh = min(h, w * 9 // 16)
        top = (h - nh) // 2
        im = im.crop((0, top, w, top + nh)).resize((1920, 1080), Image.LANCZOS)
        out = ROOT / "img" / "blog" / f"{a.name}.webp"
        out.parent.mkdir(parents=True, exist_ok=True)
        im.save(out, quality=82, method=6)
    print(f"OK /img/blog/{out.name} ({out.stat().st_size // 1024} KB), Credits: {data.get('creditsConsumed')}")


if __name__ == "__main__":
    main()
