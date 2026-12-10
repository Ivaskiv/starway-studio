import { prisma } from '../../db/client.js'

export async function createResponse(input: {
  microTaskId: string
  userId: string
  reflection: string
  completed?: boolean
  allowAnalysis?: boolean
}) {
  const data = {
    reflection: input.reflection,
    ...(input.completed === undefined ? {} : { completed: input.completed, completedAt: input.completed ? new Date() : null }),
    ...(input.allowAnalysis === undefined ? {} : { allowAnalysis: input.allowAnalysis }),
  }
  return prisma.$transaction(async tx => {
    const task = await tx.$queryRaw<Array<{ id: string }>>`SELECT "id" FROM "MicroTask" WHERE "id" = ${input.microTaskId} AND "userId" = ${input.userId} FOR UPDATE`
    if (!task.length) return null
    return tx.microTaskResponse.upsert({
      where: { microTaskId: input.microTaskId },
      create: { microTaskId: input.microTaskId, userId: input.userId, ...data },
      update: data,
    })
  })
}

export async function getResponsesByUser(userId: string) {
  return prisma.microTaskResponse.findMany({ where: { userId }, orderBy: { updatedAt: 'desc' } })
}

export async function completeResponse(responseId: string, userId: string, reflection?: string, allowAnalysis?: boolean) {
  const result = await prisma.microTaskResponse.updateMany({
    where: { id: responseId, userId },
    data: {
      completed: true,
      completedAt: new Date(),
      ...(reflection === undefined ? {} : { reflection }),
      ...(allowAnalysis === undefined ? {} : { allowAnalysis }),
    },
  })
  if (!result.count) return null
  return prisma.microTaskResponse.findFirst({ where: { id: responseId, userId } })
}
