export { current, oldValue };

/** @deprecated Use current instead. */
function oldApi() {}

export { oldApi as legacy };

function current() {}

/** @deprecated Use the new value. */
const oldValue = 1;
