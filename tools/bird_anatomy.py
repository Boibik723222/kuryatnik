"""Fixed skin, horn and eye pigments in the birds' rest-pose surface coordinates."""
import numpy as np


def anatomy(xyz, weights, luminance, breed):
    x, y, z = xyz.T
    silk = breed == 'silkie'
    result = np.zeros((len(x), 4), dtype=np.uint8)
    if breed == 'chick':
        # The chick's base atlas already separates its bill and feet from the fluff.
        return result
    # Keep sculpted shadows and fine photographed detail from the base atlas.
    tone = np.clip(.73 + .50 * luminance / 180, .58, 1.30)

    def paint(mask, color, detail, coverage=None):
        if np.any(mask):
            pigment = np.asarray(color)
            if pigment.ndim == 2:
                pigment = pigment[mask]
            result[mask, :3] = np.clip(pigment * detail[mask, None], 0, 255)
            result[mask, 3] = 255 if coverage is None else 255 * coverage[mask]

    def pigment(low, high, amount):
        a = np.clip(amount[:, None], 0, 1)
        return np.asarray(low) + a * (np.asarray(high) - low)

    legs, bill, comb, eyelids = weights.T
    feet = (legs > .60) | (y < .021)
    if silk:
        # The feathered shank extends outwards and behind the actual toes.
        feet &= (y < .016) | ((np.abs(np.abs(x)-.033)<.013) & (z>-.012))
    rings = np.cos(y*1700 + 1.8*np.sin(z*175))
    toe_rings = np.cos(z*1630 + np.abs(x)*390)
    ridges = np.where(y>.018,rings,toe_rings)
    scale = .98 - .065*np.maximum(ridges,0)**4
    legs_color = {'silkie': (71,73,76), 'polish': (127,120,105), 'catalana': (109,111,107)}
    paint(feet,legs_color[breed],tone*scale)

    # The beak joint also influences the skin around the mouth. Its dominant
    # weights and narrow centerline isolate the keratin from the cheeks.
    lower_bill = np.clip((bill-.64)/.14,0,1) * np.clip((.016-np.abs(x))/.003,0,1)
    lower_bill *= (z>.112) & (y>.255)
    upper_bill = np.clip((.011-np.abs(x))/.002,0,1) * np.clip((z-.125)/.004,0,1)
    upper_bill *= (y>.289) & (y < .306-.52*(z-.128))
    coverage = np.maximum(lower_bill,upper_bill)
    ridge = np.clip((y-.273)/.031,0,1)
    horn = pigment((57,53,53),(111,104,91),ridge) if silk else (
        pigment((119,94,63),(203,179,128),ridge) if breed=='polish' else
        pigment((108,78,56),(194,158,103),ridge))
    paint(coverage>0,horn,tone*(1-.12*np.clip((z-.131)/.026,0,1)),coverage)

    # A feather crest is part of the plumage; only fleshy comb and wattles are tinted.
    grain = .023*np.sin(5100*x+2400*z)*np.cos(3500*y-1200*z)
    red = pigment((63,37,48),(117,70,80),(y-.266)/.11) if silk else (
        pigment((99,41,46),(166,82,82),(y-.261)/.10) if breed=='polish' else
        pigment((124,40,47),(201,93,85),(y-.278)/.116))
    paint(comb>.38,red,tone*(.96+grain),np.clip((comb-.38)/.18,0,1))

    cy,cz,ry,rz = (.306,.108,.0049,.0053) if silk else (.302,.104,.0055,.0058)
    u,v=(z-cz)/rz,(y-cy)/ry
    radius=np.hypot(u,v)
    eye=(radius<1.04) & (np.abs(x)>.008)
    # A bounded socket avoids painting adjacent crest feathers near the eye.
    eye &= (np.abs(x)<.020) | (eyelids>.55)
    iris=(92,68,39) if silk else (179,106,38)
    spokes=.94+.065*np.cos(np.arctan2(v,u)*23+radius*5)
    paint(eye,iris,spokes*(1-.52*np.clip((radius-.74)/.27,0,1)))
    paint(eye & (radius<.47),(28,22,18),np.ones_like(y))
    paint(eye & ((u-.20)**2+(v-.29)**2<.016),(228,220,194),np.ones_like(y))
    return result

