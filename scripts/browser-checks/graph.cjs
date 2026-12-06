const assert=require('node:assert/strict');
module.exports=({size,checks})=>{
  if(!size)return;
  assert.equal(checks.hiddenGraphNodes,0,'hidden graph rendered new layout');
  if(size===1000){
    assert.ok(checks.fullGraphWorkers>0,'large graph did not start a worker');
    assert.equal(checks.reopenGraphWorkers,checks.fullGraphWorkers,'reopening discarded cached layout');
  }
};
