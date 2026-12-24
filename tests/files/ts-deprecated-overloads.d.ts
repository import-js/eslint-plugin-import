export function someDeprecated(items: string[]): string;
/**
 * @deprecated pass an array instead!
 */
export function someDeprecated(...items: string[]): string;

/**
 * @deprecated don't use the first overload!
 */
export function allDeprecated(item: string): string;
/**
 * @deprecated don't use the last overload!
 */
export function allDeprecated(item: number): string;

export default function someDeprecatedDefault(items: string[]): string;
/**
 * @deprecated pass an array instead!
 */
export default function someDeprecatedDefault(...items: string[]): string;
