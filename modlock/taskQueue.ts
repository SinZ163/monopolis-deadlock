import { CustomNetTables } from "./CustomNetTables";

/** Empty queue used at match start, and as the fallback when the table is missing. */
export function emptyTaskQueue(): TaskQueueState {
    return { tasks: [] };
}

export function getTaskQueue(net: CustomNetTables): TaskQueueState {
    const q = net.GetTableValue("misc", "task_queue");
    if (!q || !Array.isArray(q.tasks)) {
        return emptyTaskQueue();
    }
    return {
        tasks: q.tasks.slice(),
        ...(q.resume ? { resume: q.resume } : {}),
    };
}

export function setTaskQueue(net: CustomNetTables, queue: TaskQueueState): void {
    const next: TaskQueueState = { tasks: queue.tasks };
    if (queue.resume) {
        next.resume = queue.resume;
    }
    net.SetTableValue("misc", "task_queue", next);
}

export function isQueueEmpty(queue: TaskQueueState): boolean {
    return queue.tasks.length === 0;
}

let nextTaskId = 1;
export function newTaskId(): string {
    const id = `q${nextTaskId}`;
    nextTaskId += 1;
    return id;
}

/**
 * Append a task. `resumeIfEmpty` is stored only when the queue has no tasks
 * and no resume yet; never overwrite an already captured resume.
 */
export function enqueueTask(net: CustomNetTables, task: QueueTask, resumeIfEmpty: QueueResume): TaskQueueState {
    const q = getTaskQueue(net);
    if (q.tasks.length === 0 && !q.resume) {
        q.resume = resumeIfEmpty;
    }
    q.tasks.push(task);
    setTaskQueue(net, q);
    return q;
}

/**
 * Insert tasks at the front (nested work). Does not overwrite an existing resume.
 * If the queue has no tasks and no resume yet, `resumeIfEmpty` is captured.
 */
export function unshiftTasks(net: CustomNetTables, tasks: QueueTask[], resumeIfEmpty: QueueResume): TaskQueueState {
    const q = getTaskQueue(net);
    if (q.tasks.length === 0 && !q.resume) {
        q.resume = resumeIfEmpty;
    }
    q.tasks.unshift(...tasks);
    setTaskQueue(net, q);
    return q;
}

/**
 * Complete (pop) the head task. When the queue drains, `resume` is taken off the
 * table and returned so the caller can apply it. The official turn is not changed here.
 */
export function completeHeadTask(net: CustomNetTables): {
    completed: QueueTask | undefined;
    queue: TaskQueueState;
    drained: boolean;
    resume?: QueueResume;
} {
    const q = getTaskQueue(net);
    const completed = q.tasks.shift();
    if (!completed) {
        return { completed: undefined, queue: q, drained: true, resume: q.resume };
    }
    const drained = q.tasks.length === 0;
    const resume = drained ? q.resume : undefined;
    if (drained) {
        delete q.resume;
    }
    setTaskQueue(net, q);
    return { completed, queue: q, drained, resume };
}

/** Overwrite resume on a non-empty queue (e.g. official turn player went bankrupt). */
export function setQueueResume(net: CustomNetTables, resume: QueueResume): void {
    const q = getTaskQueue(net);
    if (q.tasks.length === 0) {
        return;
    }
    q.resume = resume;
    setTaskQueue(net, q);
}

/** Drop non-auction tasks whose actor is `actor`. Auctions stay in place. */
export function removeActorTasks(net: CustomNetTables, actor: PlayerID): QueueTask[] {
    const q = getTaskQueue(net);
    const removed: QueueTask[] = [];
    q.tasks = q.tasks.filter((task) => {
        if (task.type === "auction") {
            return true;
        }
        if (task.actor === actor) {
            removed.push(task);
            return false;
        }
        return true;
    });
    setTaskQueue(net, q);
    return removed;
}

/**
 * Insert tasks at `index` (0 = front). Does not overwrite an existing resume;
 * if the queue has no tasks and no resume yet, `resumeIfEmpty` is captured.
 */
export function insertTasksAt(net: CustomNetTables, index: number, tasks: QueueTask[], resumeIfEmpty: QueueResume): TaskQueueState {
    const q = getTaskQueue(net);
    if (q.tasks.length === 0 && !q.resume) {
        q.resume = resumeIfEmpty;
    }
    const at = Math.max(0, Math.min(index, q.tasks.length));
    q.tasks.splice(at, 0, ...tasks);
    setTaskQueue(net, q);
    return q;
}

export function clearTaskQueue(net: CustomNetTables): void {
    setTaskQueue(net, emptyTaskQueue());
}

/** Drop leftover birthday pay_debt tasks when the birthday player is out before collection. */
export function removeBirthdayPayDebts(net: CustomNetTables): QueueTask[] {
    const q = getTaskQueue(net);
    const removed: QueueTask[] = [];
    q.tasks = q.tasks.filter((task) => {
        if (task.type === "pay_debt" && task.reason === "birthday") {
            removed.push(task);
            return false;
        }
        return true;
    });
    if (q.tasks.length === 0) {
        delete q.resume;
    }
    setTaskQueue(net, q);
    return removed;
}
