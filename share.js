// Draws a bet as an image and shares it, or downloads it where sharing is unavailable
async function shareBet(id) {
  const b = bets.find(x => x.id === id); if (!b) return;
  await document.fonts.load('800 100px "Barlow Condensed"');
  const c = Object.assign(document.createElement('canvas'), { width: 1080, height: 1080 }), g = c.getContext('2d');
  const write = (text, y, size, color) => { g.fillStyle = color; g.font = `800 ${size}px "Barlow Condensed", sans-serif`; g.fillText(text, 540, y, 920); };
  g.textAlign = 'center';
  g.fillStyle = '#0f5132'; g.fillRect(0, 0, 1080, 1080);
  g.fillStyle = '#ffffff'; g.fillRect(60, 220, 960, 700);
  write('REAPERS BET', 150, 100, '#ffffff');
  write(b.status === 'won' ? `WON ${b.paid.toLocaleString()} COINS` : b.status === 'pending' ? 'MY BET' : b.status.toUpperCase(), 340, 90, '#17201b');
  const legs = b.market === 'acca' ? b.acca_legs.map(selection) : [selection(b)];
  legs.forEach((t, i) => write(t, 450 + i * 70, 48, '#17201b'));
  write(`${b.stake} coins at ${num(b.odds)}`, 830, 60, '#56645b');
  write(me.display_name, 1010, 60, '#f2c230');
  const blob = await new Promise(r => c.toBlob(r)), file = new File([blob], 'reapers-bet.png', { type: 'image/png' });
  if (navigator.canShare?.({ files: [file] })) return navigator.share({ files: [file] }).catch(() => {});
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: file.name });
  a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  toast('Image saved');
}
