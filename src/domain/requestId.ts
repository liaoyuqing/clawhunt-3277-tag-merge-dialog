let fallbackSeq = 0;

/** 每次确认生成一个幂等键；优先用浏览器原生 UUID，缺失时用时间戳+序号+随机数兜底。 */
export function newRequestId(): string {
  const cryptoObj = globalThis.crypto;
  if (cryptoObj && typeof cryptoObj.randomUUID === 'function') {
    return cryptoObj.randomUUID();
  }
  fallbackSeq += 1;
  return `req-${Date.now().toString(36)}-${fallbackSeq.toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}
