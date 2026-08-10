import { Cell, CellType, Clue, ClueDirection, Position, Puzzle } from './types';

export function createPuzzle(templateStr: string): Puzzle {
  const template = templateStr.split('\n').map((s) => s.replace(/(\r\n|\n|\r)/gm, ''));

  const rows = template.length + 2;
  const cols = Math.max(...template.map((f) => f.length)) + 2;

  const puzzle = new Puzzle([], [])

  for (let i = 0; i < rows; i++) {
    const row: Cell[] = [];
    for (let j = 0; j < cols; j++) {
      row.push(new Cell(i, j));
    }
    puzzle.cells.push(row);
  }

  for (let i = 1; i < rows - 1; i++) {
    for (let j = 1; j < cols - 1; j++) {
      const cell = puzzle.cellAt(i, j);
      const s = template[i - 1]?.[j - 1];
      if (s === 'x' || s === undefined) {
        cell.type = CellType.black;
      } else {
        cell.type = CellType.empty;
      }
    }
  }
  for (let i = 0; i < rows; i++) {
    puzzle.cellAt(i, 0).type = CellType.outside;
    puzzle.cellAt(i, cols - 1).type = CellType.outside;
  }
  for (let j = 0; j < cols; j++) {
    puzzle.cellAt(0, j).type = CellType.outside;
    puzzle.cellAt(rows - 1, j).type = CellType.outside;
  }

  for (; ; ) {
    let changed = false;
    for (let i = 1; i < rows - 1; i++) {
      for (let j = 1; j < cols - 1; j++) {
        if (puzzle.cellAt(i, j).type === CellType.black && (
            puzzle.cellAt(i, j - 1).type === CellType.outside ||
            puzzle.cellAt(i, j + 1).type === CellType.outside ||
            puzzle.cellAt(i - 1, j).type === CellType.outside ||
            puzzle.cellAt(i + 1, j).type === CellType.outside)) {
            puzzle.cellAt(i, j).type = CellType.outside;
            changed = true;
        }
      }
    }
    if (!changed) {
      break;
    }
  }

  let clueNumber = 1;
  for (let i = 1; i < rows - 1; i++) {
    for (let j = 1; j < cols - 1; j++) {
      if (!puzzle.cellAt(i, j).isFillable()) {
       continue;
      }

      let across = false;
      let down = false;
      if (!puzzle.cellAt(i, j - 1).isFillable() && puzzle.cellAt(i, j + 1).isFillable()) {
        across = true;
      }
      if (!puzzle.cellAt(i - 1, j).isFillable() && puzzle.cellAt(i + 1, j).isFillable()) {
        down = true;
      }

      if (across) {
        puzzle.clues.push(new Clue(clueNumber, ClueDirection.across, i, j));
      }
      if (down) {
        puzzle.clues.push(new Clue(clueNumber, ClueDirection.down, i, j));
      }
      if (across || down) {
        puzzle.cellAt(i, j).clueNumber = clueNumber++;
      }
    }
  }

  for (const clue of puzzle.clues) {
    const currentPosition = new Position(clue.initialPosition.row, clue.initialPosition.col);
    while (true) {
      const currentCell = puzzle.cellAt(currentPosition.row, currentPosition.col);
      if (!currentCell.isFillable()) {
        break;
      }
      
      currentCell.clues.push(clue);

      // if (--wordLengths[0] === 0 && wordLengths.length > 1) {
      //   if (clue.direction === ClueDirection.across) {
      //     puzzle.cells[currentPosition.row][currentPosition.col].wordBoundaryAcross = true;
      //   } else {
      //     puzzle.cells[currentPosition.row][currentPosition.col].wordBoundaryDown = true;
      //   }
      //   wordLengths.shift();
      // }

      if (clue.direction === ClueDirection.across) {
        currentPosition.col++;
      } else {
        currentPosition.row++;
      }
    }
  }

  return puzzle;
}
