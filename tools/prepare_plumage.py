"""Prepare neutral buff plumage for the three adult breed materials."""
from pathlib import Path
import sys
import numpy as np
from PIL import Image

for folder in ('chicken','chicken_polish','chicken_silkie'):
    directory = Path(sys.argv[1]) / folder
    source = next(directory.glob('*_color_psd_*.webp'))
    image = Image.open(source).convert('RGBA')
    pixels = np.array(image)
    rgb = pixels[:, :, :3].astype(float) / 255
    r, g, b = rgb.transpose(2, 0, 1)
    luma = .30*r + .59*g + .11*b
    if folder == 'chicken_silkie':
        weight = np.clip((luma-.27)*4, 0, 1) * np.clip(1-(rgb.max(2)-rgb.min(2))*4,0,1)
        mapped = luma[:,:,None] * [1.04,.96,.87]
    else:
        feather = np.clip((r-b)*12,0,1) * np.clip((g-b)*20,0,1)
        detail = .27 + .73 * np.sqrt(luma)
        mapped = detail[:,:,None] * [1.10,.96,.83]
        weight = feather * .90
    pixels[:,:,:3] = np.uint8(np.clip(rgb*(1-weight[:,:,None])+mapped*weight[:,:,None],0,1)*255)
    Image.fromarray(pixels).save(directory / 'plumage.webp',quality=95)

