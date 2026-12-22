// Import this first, then load server modules with `await import()`. A static import would skip the fakes.
// Commands reach `respond`, never the real op, Keychain or approval window.
import { registerHooks } from "node:module";

export const calls = [];
let respond;
export function answer(handler) {
  calls.length = 0;
  respond = handler;
}

async function run(file, args, options, input = "") {
  const call = { file, args, env: options?.env, signal: options?.signal, input };
  calls.push(call);
  return { stdout: (await respond(call)) ?? "", stderr: "" };
}

globalThis.fakeCommands = {
  execCommand: run,
  execFile(file, args, options, callback) {
    return {
      stdin: {
        on() { return this; },
        end(input) {
          run(file, args, options, input).then(
            ({ stdout }) => callback(null, stdout, ""),
            (error) => callback(error, "", error.stderr ?? error.message),
          );
        },
      },
    };
  },
};
Object.defineProperty(process, "platform", { value: "darwin" });

const fake = (name) => ({
  url: `data:text/javascript,export const ${name} = globalThis.fakeCommands.${name}`,
  shortCircuit: true,
});
registerHooks({
  resolve(specifier, context, next) {
    if (specifier === "@getpaseo/plugin/server") return fake("execCommand");
    if (specifier === "node:child_process" && context.parentURL?.includes("/server/")) return fake("execFile");
    const local = specifier.startsWith(".") && !/\.[a-z]+$/.test(specifier);
    return next(local ? `${specifier}.ts` : specifier, context);
  },
});
