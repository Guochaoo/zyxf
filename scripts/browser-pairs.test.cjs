const {test}=require('node:test');
const assert=require('node:assert/strict');
const {pairedRows}=require('./browser-pairs.cjs');
test('exclude both sides of failed or missing pairs, retain successful pairs',()=>{
  const records=[{size:100,rep:0,label:'baseline'},{size:100,rep:0,label:'candidate'},{size:100,rep:1,label:'baseline',failure:'timeout'},{size:100,rep:1,label:'candidate'},{size:100,rep:2,label:'baseline'},{size:1000,rep:2,label:'candidate'}];
  assert.deepEqual(pairedRows(records,100,'baseline'),[records[0]]);
  assert.deepEqual(pairedRows(records,100,'candidate'),[records[1]]);
  assert.deepEqual(pairedRows(records,1000,'candidate'),[]);
  assert.equal(records.length,6);
});
