import assert from "node:assert/strict";
import { test } from "node:test";
import { Prisma } from "../generated/prisma/client";
import { AppError } from "../src/errors/AppError";
import { prisma } from "../src/lib/prisma";
import { revogarCargo } from "../src/services/admin.service";

const parametros = {
  id: "91e7a3bf-3692-4cf5-961d-ace48f1a4538",
  cargo: "ADMIN",
} as const;

const conflito = new Prisma.PrismaClientKnownRequestError("Conflito simulado", {
  code: "P2034",
  clientVersion: Prisma.prismaVersion.client,
});
const conflitoNoCommit = new Error("Conflito simulado no commit", {
  cause: { kind: "TransactionWriteConflict" },
});
conflitoNoCommit.name = "DriverAdapterError";

test("revalida a autorização ao repetir a transação de revogação", async (t) => {
  const transacaoOriginal = prisma.$transaction;
  t.after(() => { prisma.$transaction = transacaoOriginal; });
  let tentativas = 0;
  let consultas = 0;

  prisma.$transaction = async (
    operacao: unknown,
    opcoes?: { isolationLevel?: Prisma.TransactionIsolationLevel },
  ) => {
    assert.equal(opcoes?.isolationLevel, "Serializable");
    assert.ok(typeof operacao === "function");

    tentativas++;
    const tx = {
      usuario: {
        findUnique: async () => {
          consultas++;
          if (consultas === 1) return { cargos: [{ permissoes: [{ permissao: "ADMIN" }] }] };
          return { id: parametros.id, cargos: [] };
        },
      },
    } as unknown as Prisma.TransactionClient;

    await operacao(tx);
    throw conflitoNoCommit;
  };

  await assert.rejects(revogarCargo(parametros.id, parametros),
    (erro) => erro instanceof AppError && erro.statusCode === 403);
  assert.equal(tentativas, 2);
  assert.equal(consultas, 3);
});

test("retorna 409 quando os conflitos de serialização persistem", async (t) => {
  const transacaoOriginal = prisma.$transaction;
  t.after(() => { prisma.$transaction = transacaoOriginal; });
  let tentativas = 0;

  prisma.$transaction = async () => {
    tentativas++;
    throw conflito;
  };

  await assert.rejects(revogarCargo(parametros.id, parametros),
    (erro) => erro instanceof AppError && erro.statusCode === 409);
  assert.equal(tentativas, 3);
});
