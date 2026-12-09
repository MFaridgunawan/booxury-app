export function applyImageEffect(node: any, effect?: string) { // eslint-disable-line @typescript-eslint/no-explicit-any
  switch (effect) {
    case 'gold_foil': node.shadowColor('#FFD700'); node.shadowBlur(10); node.shadowOffsetX(0);  node.shadowOffsetY(0);  node.shadowOpacity(0.85); break;
    case 'emboss':    node.shadowColor('#888');   node.shadowBlur(4);  node.shadowOffsetX(2);  node.shadowOffsetY(2);  node.shadowOpacity(0.5);  break;
    case 'deboss':    node.shadowColor('#333');   node.shadowBlur(3);  node.shadowOffsetX(-2); node.shadowOffsetY(-2); node.shadowOpacity(0.6);  break;
    case 'spot_uv':  node.shadowColor('#fff');   node.shadowBlur(6);  node.shadowOffsetX(0);  node.shadowOffsetY(0);  node.shadowOpacity(0.35); break;
    default: node.shadowBlur(0); node.shadowOpacity(0);
  }
}

export function applyTextEffect(node: any, effect?: string) { // eslint-disable-line @typescript-eslint/no-explicit-any
  switch (effect) {
    case 'gold_foil': node.shadowColor('#FFD700'); node.shadowBlur(12); node.shadowOffsetX(0);  node.shadowOffsetY(0);  node.shadowOpacity(0.9);  break;
    case 'emboss':    node.shadowColor('#fff');   node.shadowBlur(2);  node.shadowOffsetX(1);  node.shadowOffsetY(1);  node.shadowOpacity(0.7);  break;
    case 'deboss':    node.shadowColor('#333');   node.shadowBlur(3);  node.shadowOffsetX(-1); node.shadowOffsetY(-1); node.shadowOpacity(0.6);  break;
    case 'spot_uv':  node.shadowColor('#e0e0ff'); node.shadowBlur(8); node.shadowOffsetX(0);  node.shadowOffsetY(0);  node.shadowOpacity(0.4);  break;
    default: node.shadowBlur(0); node.shadowOpacity(0);
  }
}
