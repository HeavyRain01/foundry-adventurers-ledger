import { Server } from "node:net";

const port = Number(process.argv.find((argument) => argument.startsWith("--port="))?.slice(7));
const listen = Server.prototype.listen;

// Foundry 14.369 otherwise binds the disposable game listener to a wildcard.
Server.prototype.listen = function (target, ...args) {
  if (target !== port) return listen.call(this, target, ...args);
  this.once("listening", () => {
    if (this.address()?.address !== "127.0.0.1") throw Error("Unexpected Foundry bind address.");
  });
  const callback = args.find((argument) => typeof argument === "function");
  return listen.call(this, { port, host: "127.0.0.1" }, callback);
};
