export {};
declare global {
  interface Window { api: { invoke: (ch: string, ...a: any[]) => Promise<any>; on: (ch: string, cb: (...a: any[]) => void) => () => void } }
}
