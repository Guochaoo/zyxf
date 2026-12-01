const assert=require('node:assert/strict');
module.exports=({size,checks})=>{
  if(size)assert.equal(checks.resultAnimation,'none','completed search still animates');
};
