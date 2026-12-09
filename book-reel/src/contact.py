"""Contact sheet of rendered stills for review: python3 src/contact.py out.jpg img1 img2 ..."""
import sys
from PIL import Image, ImageDraw, ImageFont
out, files = sys.argv[1], sys.argv[2:]
cols = 4
tw, th = 405, 720
rows = (len(files) + cols - 1) // cols
sheet = Image.new("RGB", (cols * tw, rows * (th + 30)), (30, 30, 30))
f = ImageFont.truetype("/home/user/wiwi/book-reel/assets/fonts/Cinzel-700.ttf", 22)
for i, p in enumerate(files):
    im = Image.open(p).resize((tw, th), Image.LANCZOS)
    x, y = (i % cols) * tw, (i // cols) * (th + 30)
    sheet.paste(im, (x, y + 30))
    ImageDraw.Draw(sheet).text((x + 8, y + 3), p.split("_")[-1].replace(".jpg", ""), font=f, fill=(255, 220, 120))
sheet.save(out, quality=85)
