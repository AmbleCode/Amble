// Binds the application source a release lane builds to the delivery tooling that runs it. The
// macOS lane reads this file from the workflow commit, not from the candidate it checks out, so a
// candidate cannot change its own admission rule.
import assert from 'node:assert/strict';

export function validateProductBinding({ source, workflowSource, event, tag, version }, resolveTag) {
  assert.match(source, /^[a-f0-9]{40}$/);
  assert.match(workflowSource, /^[a-f0-9]{40}$/);
  if (source !== workflowSource) assert.equal(event, 'workflow_dispatch');
  if (tag) {
    const match = /^(apple|desktop)-v(\d+\.\d+\.\d+)(-test\.[1-9]\d*)?$/.exec(tag);
    assert(match, 'Invalid product tag');
    assert.equal(match[2], version, 'Product tag version differs');
    assert.equal(resolveTag(tag), source, 'Product tag source differs');
  } else assert.equal(source, workflowSource, 'Separate product source requires its immutable tag');
}
