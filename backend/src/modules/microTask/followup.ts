// backend/src/modules/microTask/followup.ts
import { MicroTaskResponse } from "./types.js"

export const microTaskFollowup = {
  buildAIContext(response: MicroTaskResponse) {
    return {
      type: 'microTaskResult',
      completed: response.completed,
      reflection: response.allowAnalysis === true ? response.reflection ?? null : null,

      event: 'microTask.completed',
      microTaskId: response.microTaskId,
      
    }
  },
}
