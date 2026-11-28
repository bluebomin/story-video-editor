import array,math,subprocess
import imageio_ffmpeg
raw=subprocess.check_output([imageio_ffmpeg.get_ffmpeg_exe(),'-v','error','-i','exports/smoke-audio.mp4','-f','s16le','-ac','1','-ar','8000','-'])
a=array.array('h',raw)
def rms(start,end):
 s=a[int(start*8000):int(end*8000)]
 return math.sqrt(sum(x*x for x in s)/len(s))
levels=[rms(0,.5),rms(1.3,1.8),rms(3.5,3.9)]
assert levels[0]<5 and levels[1]>500 and levels[2]<5,levels
assert abs(len(a)/8000-4)<.06
print('PASS: MP4 4s, silent before 1s, trimmed music at 1-3s, silent after 3s; RMS',levels)
