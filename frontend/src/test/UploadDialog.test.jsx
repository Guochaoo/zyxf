import { test, expect, vi } from 'vitest';
import { render, fireEvent, screen, waitFor } from '@testing-library/react';
const mock=vi.hoisted(()=>vi.fn());
vi.mock('../api.js',()=>({uploadFile:mock}));
import UploadDialog from '../components/UploadDialog.jsx';
test('busy upload can be explicitly stopped and does not start later queued files', async ()=>{
  mock.mockImplementation(({signal})=>new Promise((_,reject)=>signal.addEventListener('abort',()=>reject(Object.assign(new Error('stopped'),{uploadUncertain:true})),{once:true})));
  const onClose=vi.fn(),onDone=vi.fn();
  const {container}=render(<UploadDialog folderId={1} onClose={onClose} onDone={onDone}/>);
  fireEvent.change(container.querySelector('input[type=file]'),{target:{files:Array.from({length:4},(_,i)=>new File(['x'],i+'.pdf'))}});
  fireEvent.click(screen.getByRole('button',{name:'开始上传'}));
  await waitFor(()=>expect(mock).toHaveBeenCalledTimes(3));
  fireEvent.click(screen.getByRole('button',{name:'停止上传'}));
  await waitFor(()=>expect(onDone).toHaveBeenCalledTimes(1));
  expect(mock).toHaveBeenCalledTimes(3);
  expect(screen.getAllByText(/上传结果未确认/)).toHaveLength(3);
  fireEvent.click(screen.getAllByRole('button',{name:'关闭'})[0]);
  expect(onClose).toHaveBeenCalledTimes(1);
});
