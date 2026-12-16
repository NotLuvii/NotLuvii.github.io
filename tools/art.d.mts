export declare function findBlender(
  env?: Record<string, string | undefined>,
  fs?: { exists(path: string): boolean; list(dir: string): string[] },
  programFiles?: string,
): string;
export declare function compress(input: string, output: string): Promise<void>;
