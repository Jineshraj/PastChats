"""Regenerate synthetic WhatsApp ZIPs with Python, Pillow and a local FFmpeg."""
import io
import os
from pathlib import Path
import subprocess
import tempfile
from zipfile import ZipFile, ZIP_DEFLATED, ZIP_STORED
from PIL import Image, ImageDraw

root = Path(__file__).parent
def encode(filename, *args):
    with tempfile.TemporaryDirectory() as temp:
        path = Path(temp) / filename
        subprocess.run([os.environ.get('FFMPEG','ffmpeg'), '-v','error', '-f','lavfi','-i', *args, str(path)], check=True)
        return path.read_bytes()

def image(fmt):
    buf = io.BytesIO()
    im = Image.new("RGB", (520,320), "#84bcdd")
    draw = ImageDraw.Draw(im)
    draw.ellipse((310,30,410,130), fill="#ffdd91")
    draw.polygon([(0,225),(220,70),(480,320),(0,320)],fill="#476782")
    draw.polygon([(520,80),(100,320),(520,320)],fill="#32665c")
    im.save(buf, fmt)
    return buf.getvalue()

jpg = image('JPEG')
files = {
    "Family/_chat.txt": """[23/03/25, 09:00:00] Alex: <attached: IMG-20250323-WA0012.jpg>
Our weekend trip 🌻
[23/03/25, 09:01:01] മീര: PTT-20250323-WA0001.opus (file attached)
[23/03/25, 09:02:00] Alex: <attached: 000003-VIDEO.webm>
[23/03/25, 09:04:00] Alex: <attached: STK-20250323-WA0010.webp>
[23/03/25, 09:05:00] മീര: See https://example.invalid/trip and https://example.invalid/route
[23/03/25, 10:00:00] Alex: <attached: Documents/notes.txt>
[23/03/25, 10:01:00] Alex: <attached: lost.jpg>
[23/03/25, 10:02:00] Alex: <attached: duplicate.jpg>
[23/03/25, 10:03:00] Alex: <attached: two/duplicate.jpg>
[23/03/25, 10:04:00] Alex: <attached: unsupported.avi>
[23/03/25, 10:05:00] Alex: <attached: broken.jpg>
[23/03/25, 10:06:00] Alex: <attached: page.html>
[23/03/25, 10:07:00] Alex: <attached: odd-codec.mp4>
[23/03/25, 10:08:00] Alex: <Media omitted>""",
    "Family/Images/IMG-20250323-WA0012.jpg":jpg,
    "Family/Audio/PTT-20250323-WA0001.opus":encode("note.opus","sine=frequency=540:duration=2","-c:a","libopus"),
    "Family/000003-VIDEO.webm":encode("short.webm","testsrc2=size=160x90:rate=12:duration=2","-c:v","libvpx"),
    "Family/STK-20250323-WA0010.webp":image("WEBP"),
    "Family/Documents/notes.txt":"Meeting time 5:30\nനമസ്കാരം\n<script>alert(1)</script>",
    "one/duplicate.jpg":jpg, "Family/two/duplicate.jpg":jpg,
    "Family/unsupported.avi":encode("raw.avi","color=blue:size=64x64:duration=1","-c:v","ffv1"),
    "Family/odd-codec.mp4":encode("odd.mp4","color=red:size=64x64:duration=1","-c:v","mpeg4"),
    "Family/page.html":'<img src="https://example.invalid/never"><script>alert(1)</script>',
    "Family/broken.jpg":b"corrupt-test-data",
}
with ZipFile(root/"Family.zip","w", ZIP_DEFLATED) as z:
    for name,data in files.items():
        z.writestr(name,data,compress_type=ZIP_STORED if name.endswith("broken.jpg") else ZIP_DEFLATED)
path=root/"Family.zip"
path.write_bytes(path.read_bytes().replace(b"corrupt-test-data", b"Corrupt-test-data"))
with ZipFile(root/"Android.zip","w",ZIP_DEFLATED) as z:
    z.writestr("Chat/WhatsApp Chat with Friends.txt","31/01/2026, 12:30 PM - Alex: photo.jpg (file attached)\n31/01/2026, 12:31 PM - Me: Hello 🌼")
    z.writestr("Chat/Media/photo.jpg",jpg)
if os.getenv("LARGE_ZIP"):
    with ZipFile(root/"large.zip","w", ZIP_STORED) as z:
        z.writestr("_chat.txt", "".join(f"31/01/26, 10:15 - Alex: item{i}.bin (file attached)\n" if i<64 else f"31/01/26, 10:16 - Me: Message {i} 🌼\n" for i in range(10000)),compress_type=ZIP_DEFLATED)
        for i in range(64):
            z.writestr(f"media/item{i}.bin",os.urandom(1024**2))
