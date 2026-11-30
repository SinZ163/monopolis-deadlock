declare interface Modlock {
    data(handler: (data: any) => void): void;
    route(name: string, handler: (data: any) => void): void;
    /** Sends an action (and optional JSON payload, <= 180 bytes) to the layout's onAction on the server. False when it could not be sent. */
    press(action: string, payload?: unknown): boolean;
    onUnload(handler: () => void): void;
}
declare var Modlock: Modlock;
