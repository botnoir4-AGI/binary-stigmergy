// Pure binary-stigmergy byte protocol. No I/O or Cloudflare bindings.
export const TYPE = Object.freeze({
  ATTRACT: 0x00,
  REPEL: 0x40,
  LOCK: 0x80,
  DECAY: 0xC0,
});

export function mergeSignal(currentValue, incomingValue) {
  const current = Number(currentValue) & 0xff;
  const incoming = Number(incomingValue) & 0xff;
  return (incoming & 0xc0) === TYPE.REPEL ? incoming : (current | incoming);
}

export function inspectSignal(value) {
  const byte = Number(value) & 0xff;
  const type = byte & 0xc0;
  const intensity = (byte >> 3) & 0x07;
  const ttl = byte & 0x07;
  const nextTtl = ttl >> 1;
  const action = type === TYPE.ATTRACT && intensity >= 2;

  if (nextTtl === 0) {
    return {
      value: 0, type: 0, intensity: 0, ttl: 0,
      action: false, evaporated: true, delete: true,
    };
  }

  return {
    value: (byte & 0xf8) | nextTtl,
    type, intensity, ttl: nextTtl,
    action, delete: false,
  };
}
