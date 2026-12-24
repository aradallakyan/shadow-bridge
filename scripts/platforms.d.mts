export type PlatformName = 'crazygames' | 'gamepix' | 'poki' | 'gamedistribution' | 'itch' | 'web' | 'local';
export interface BuildTarget {
  id: string;
  platform: PlatformName;
  label: string;
  env: Record<string, string>;
}
export interface HeadTag {
  tag: string;
  attrs?: Record<string, string>;
  children?: string;
}
export declare const SDK_URLS: Record<'crazygames' | 'gamepix' | 'poki' | 'gamedistribution', string>;
export declare const SDK_HOSTS: Record<'crazygames' | 'gamepix' | 'poki' | 'gamedistribution', string[]>;
export declare const PLATFORMS: readonly PlatformName[];
export declare const TARGETS: BuildTarget[];
export declare const DOCS: Record<PlatformName, string>;
export declare const SDK_VERIFICATION: Record<PlatformName, { level: 'documented' | 'partial' | 'not-applicable'; note: string }>;
export declare const SDK_MARKERS: Record<'crazygames' | 'gamepix' | 'poki' | 'gamedistribution' | 'local', string[]>;
export declare const PORTAL_TEST: PlatformName[];
export declare function isPlatform(name: string): name is PlatformName;
export declare function findTarget(id: string): BuildTarget | null;
export declare function expectedSdk(platform: PlatformName, env: Record<string, string>): { html: string[]; bundle: string[]; optional: boolean };
export declare function headTags(platform: PlatformName, env: Record<string, string>): HeadTag[];
export declare function configProblems(platform: PlatformName, env: Record<string, string>): string[];
