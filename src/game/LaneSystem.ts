import { LaneIndex } from '../types/game';

export const LANE_WIDTH = 3.2;
export const LANE_INDICES: readonly LaneIndex[] = [-1, 0, 1];
export const ROAD_WIDTH = LANE_WIDTH * 3 + 1.4; // 11.0 units total track width

export class LaneSystem {
  public static getLaneX(lane: LaneIndex): number {
    return lane * LANE_WIDTH;
  }

  public static clampLane(value: number): LaneIndex {
    if (value <= -1) return -1;
    if (value >= 1) return 1;
    return 0;
  }

  public static shiftLane(current: LaneIndex, delta: -1 | 1): LaneIndex {
    const next = current + delta;
    return LaneSystem.clampLane(next);
  }

  public static getRandomLane(): LaneIndex {
    return LANE_INDICES[Math.floor(Math.random() * LANE_INDICES.length)];
  }
}
