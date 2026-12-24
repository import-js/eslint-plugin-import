export = someDeprecated;

declare function someDeprecated(items: string[]): string;
/**
 * @deprecated pass an array instead!
 */
declare function someDeprecated(...items: string[]): string;

declare namespace someDeprecated {
  function someDeprecatedMember(items: string[]): string;
  /**
   * @deprecated pass an array instead!
   */
  function someDeprecatedMember(...items: string[]): string;

  /**
   * @deprecated don't use the first overload!
   */
  function allDeprecatedMember(item: string): string;
  /**
   * @deprecated don't use the last overload!
   */
  function allDeprecatedMember(item: number): string;
}
