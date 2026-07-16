declare module 'deasync' {
  function deasync(fn: (...args: unknown[]) => unknown): (...args: unknown[]) => unknown;
  namespace deasync {
    function loopWhile(predicate: () => boolean): void;
  }
  export = deasync;
}
