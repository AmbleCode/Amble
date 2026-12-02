import { z } from "zod";

const integer = (max: number, min = 0) =>
  z
    .string()
    .regex(/^\d{1,10}$/)
    .refine((value) => Number(value) >= min && Number(value) <= max);
const timestamp = z.string().regex(/^\d{1,16}$/);
const stream = integer(65535);
const acknowledgement = {
  sync: z.tuple([timestamp], timestamp).refine((args) => args.length <= 3),
  ack: z.tuple([stream, z.string().max(255), integer(65535)]),
  nop: z.tuple([]),
  disconnect: z.tuple([]),
};
const input = {
  key: z.tuple([integer(0xffffffff), z.enum(["0", "1"])]),
  mouse: z
    .tuple([integer(7680), integer(4320), integer(31)], timestamp)
    .refine((args) => args.length <= 4),
  size: z.tuple([integer(7680, 320), integer(4320, 200)]),
};
const clipboardInput = {
  clipboard: z.tuple([stream, z.literal("text/plain")]),
  blob: z.tuple([
    stream,
    z
      .string()
      .max(8192)
      .regex(/^[A-Za-z0-9+/]*={0,2}$/),
  ]),
  end: z.tuple([stream]),
};
/** Handshake, arbitrary tunnels, file transfer, pipes, printing and recording are excluded. */
export function allowsDesktopInstruction(
  instruction: string[],
  control: boolean,
  clipboard: boolean,
): boolean {
  const [opcode, ...args] = instruction;
  const permitted: Record<string, z.ZodType> = {
    ...acknowledgement,
    ...(control ? input : {}),
    ...(control && clipboard ? clipboardInput : {}),
  };
  return !!opcode && Object.hasOwn(permitted, opcode) && permitted[opcode]!.safeParse(args).success;
}
