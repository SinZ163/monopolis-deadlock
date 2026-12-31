import { Connection } from "modlock";

export interface ServerPlayerState extends PlayerState {
    connection: Connection;
    /** Session key of the player this seat belongs to (steamId, or bot:<slot>:<generation>). */
    key: string;
}

export interface CustomNetTableDeclarations {
    property_ownership: Record<PurchasableTiles, PropertyOwnership>,
    player_state: Record<PlayerID, ServerPlayerState>,
    misc: {
        current_turn: TurnState
        housing_market: {
            houses: number,
            hotels: number,
        },
        price_definition: Record<Tiles,SpaceDefinition>,
        auction: AuctionState,
        trade: TradeState,
        ui_state: UIState,
        task_queue: TaskQueueState,
        /** Free Parking pot. `shown` is the soul pile on the tile (rule on and amount > 0). */
        free_parking: { amount: number; shown: boolean },
        /** Match clock. Sent at start, on a debug shorten, and at expiry. Clients count down locally. */
        match_clock: MatchClockState,
    }
}

/**
 * One set of net tables. Each GameMode owns its own instance, so a finished match keeps its
 * frozen tables (for the postgame HUD of anyone still on its podium) while a new match runs
 * with fresh ones. hud.tsx routes each player the tables of the match the session maps them to.
 */
export class CustomNetTables {
    state: Partial<CustomNetTableDeclarations> = {};
    GetTableValue<
        TName extends keyof CustomNetTableDeclarations,
        T extends CustomNetTableDeclarations[TName],
        K extends keyof T,
    >(
        tableName: TName,
        keyName: K,
    ): T[K] {
        let table = (this.state[tableName] ?? {}) as T;
        return table[keyName];
    }
    SetTableValue<
        TName extends keyof CustomNetTableDeclarations,
        T extends CustomNetTableDeclarations[TName],
        K extends keyof T,
    >(
        tableName: TName,
        keyName: K,
        value: T[K],
    ): boolean {
        let table = this.state[tableName] as T | undefined;
        if (!table) {
            table = {} as unknown as T;
            this.state[tableName] = table;
        }
        table[keyName] = value;
        return true;
    }
    /** Drops every table; used when the owning GameMode is disposed. */
    Clear(): void {
        this.state = {};
    }
}

export default CustomNetTables;
