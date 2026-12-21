export namespace Shapes {
  export interface Point { x: number }
  export const origin: Point = { x: 0 };
}

export interface Point { y: number }

export namespace Unused {
  export interface Item {}
}
export namespace Unused {
  export const count = 1;
}

export namespace Merged {
  export interface Info {}
}
export class Merged {}
