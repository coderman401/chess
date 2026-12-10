import { Difficulty } from '../chess/types';

export interface DifficultyConfig {
  label: string;
  defaultMinutes: number;
  editable: boolean;
  /** UCI setoption lines sent before each search. */
  uci: string[];
  /** UCI go command. */
  go: string;
}

export const DIFFICULTIES: Record<Difficulty, DifficultyConfig> = {
  easy: {
    label: 'Easy',
    defaultMinutes: 20,
    editable: false,
    uci: [
      'setoption name UCI_LimitStrength value false',
      'setoption name Skill Level value 0',
    ],
    go: 'go depth 1',
  },
  hard: {
    label: 'Hard',
    defaultMinutes: 15,
    editable: true,
    uci: [
      'setoption name Skill Level value 20',
      'setoption name UCI_LimitStrength value true',
      'setoption name UCI_Elo value 1500',
    ],
    go: 'go movetime 600',
  },
  expert: {
    label: 'Expert',
    defaultMinutes: 10,
    editable: true,
    uci: [
      'setoption name UCI_LimitStrength value false',
      'setoption name Skill Level value 20',
    ],
    go: 'go movetime 1200',
  },
};

/** Chance that Easy plays a uniformly random legal move instead of asking the engine. */
export const EASY_RANDOM_CHANCE = 0.25;

export const TIME_OPTIONS_COMPUTER = [5, 10, 15, 20, 30];
export const TIME_OPTIONS_TWO_PLAYER = [3, 5, 10, 15, 30];
