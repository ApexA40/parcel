/** The parts of africastalking-client (1.0.8) the adapter uses. The package ships no types. */
declare module "africastalking-client" {
    export interface AtClientOptions {
        iceServers?: { urls: string | string[]; username?: string; credential?: string }[];
        sounds?: { ringing?: string; dialing?: string };
    }
    export class Client {
        constructor(token: string, options?: AtClientOptions);
        on(event: string, fn: (params?: any) => void): void;
        call(to: string): void;
        answer(): void;
        hangup(): void;
        dtmf(digits: string): void;
        mute(): void;
        unmute(): void;
        destroy(): void;
    }
    const Africastalking: { Client: typeof Client };
    export default Africastalking;
}
