// tslint:disable:max-classes-per-file

export enum CellType {
  black,
  empty,
  outside,
}

export enum ClueDirection {
  across,
  down,
}

export class Clue {
  public initialPosition: Position;

  constructor(
    public clueNumber: number,
    public direction: ClueDirection,
    row: number,
    col: number,
  ) {
    this.initialPosition = new Position(row, col);
  }

  equals(other: Clue): boolean {
    return this.clueNumber === other.clueNumber && this.direction === other.direction;
  }

  isComplete(puzzle: Puzzle): boolean {
    const cells = puzzle.cells.flat().filter(cell => 
      cell.clues.some(clue => clue.equals(this))
    );
    return cells.every(cell => !cell.isEmpty());
  }
}

// Where somebody is looking. Stored under the puzzle but outside the Puzzle
// class, so it is read straight off the snapshot rather than through deepkit.
// The clue is identified by number and direction rather than by reference,
// since the receiving end has to resolve it against its own Clue instances.
export type Cursor = {
  color: string;  // A palette key, not a hex.
  row: number;
  col: number;
  clueNumber: number;
  direction: ClueDirection;
}

export class Position {
  constructor(public row: number, public col: number) {
    this.row = row;
    this.col = col;
  }
}

export class Cell {
  public solution: string = '';
  public author: string = '';
  public isPencil: boolean = false;
  public type: CellType = CellType.empty;
  public clueNumber: number | null = null;
  public clues: Array<Clue> = [];
  public position: Position;
  public wordBoundaryAcross: boolean = false;
  public wordBoundaryDown: boolean = false;

  constructor(row: number, col: number) {
    this.position = new Position(row, col);
  }
  public isFillable() { return this.type === CellType.empty; }
  public isEmpty()    { return this.solution == '' || this.solution == ' '; }
  public isComplete() { return !this.isFillable() || !this.isEmpty(); }
}

export class Puzzle {
  constructor(
    public cells: Cell[][] = [],
    public clues: Clue[] = []
  ) {}

  // cells is always a complete rectangular grid, so an in-bounds (row, col)
  // is always populated; out-of-bounds is a caller bug, not something to
  // handle here.
  cellAt(row: number, col: number): Cell {
    return this.cells[row]![col]!;
  }

  isComplete(): boolean {
    return this.cells.flat().every(cell => cell.isComplete());
  }
}
