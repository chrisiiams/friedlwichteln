import { randomInt } from 'node:crypto'

export function drawAssignments(
  participantIds: readonly string[],
  randomIndex: (exclusiveMax: number) => number = randomInt,
) {
  if (participantIds.length < 2)
    throw new RangeError('At least two participants are required')
  if (new Set(participantIds).size !== participantIds.length) {
    throw new RangeError('Participant IDs must be unique')
  }

  for (;;) {
    const recipients = [...participantIds]
    for (let index = recipients.length - 1; index > 0; index--) {
      const other = randomIndex(index + 1)
      if (!Number.isInteger(other) || other < 0 || other > index) {
        throw new RangeError('Random index is outside the shuffle range')
      }
      const recipient = recipients[index]
      recipients[index] = recipients[other]
      recipients[other] = recipient
    }

    if (
      recipients.every(
        (recipientId, index) => recipientId !== participantIds[index],
      )
    ) {
      return participantIds.map((giverId, index) => ({
        giverId,
        recipientId: recipients[index],
      }))
    }
  }
}
