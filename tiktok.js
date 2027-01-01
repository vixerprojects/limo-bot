const outPath = path.join(tmpDir, 'slideshow.mp4');
    let args = [];

    if (imageBuffers.length === 1 && audioBuffer?.length) {
      // Single photo + audio -> hold photo for the FULL song length (max 60s safety cap)
      const imgPath = path.join(tmpDir, 'img_00.jpg');
      const audioPath = path.join(tmpDir, 'audio.mp3');
      fs.writeFileSync(audioPath, audioBuffer);
      args = [
        '-y',
        '-loop', '1',
        '-i', imgPath,
        '-i', audioPath,
        '-vf', 'fps=15,scale=720:1280:force_original_aspect_ratio=decrease,pad=720:1280:(ow-iw)/2:(oh-ih)/2,format=yuv420p',
        '-c:v', 'libx264',
        '-preset', 'ultrafast',
        '-crf', '28',
        '-c:a', 'aac',
        '-b:a', '128k',
        '-threads', '1',
        '-t', '60',
        '-shortest',
        '-movflags', '+faststart',
        outPath
      ];
      console.log('TikTok slideshow: 1 photo, full audio length (max 60s)');
    } else {
      args = ['-y', '-f', 'concat', '-safe', '0', '-i', listFile];
      if (audioBuffer?.length) {
        const audioPath = path.join(tmpDir, 'audio.mp3');
        fs.writeFileSync(audioPath, audioBuffer);
        args.push('-stream_loop', '-1', '-i', audioPath);
      }
      args.push(
        '-t', String(totalDuration),
        '-vf', 'fps=15,scale=720:1280:force_original_aspect_ratio=decrease,pad=720:1280:(ow-iw)/2:(oh-ih)/2,format=yuv420p',
        '-c:v', 'libx264',
        '-preset', 'ultrafast',
        '-crf', '28',
        '-threads', '1',
        '-movflags', '+faststart'k
      );
      if (audioBuffer?.length) {
        args.push('-c:a', 'aac', '-b:a', '128k', '-map', '0:v:0', '-map', '1:a:0');
      }
      args.push(outPath);
      console.log(`TikTok slideshow: ${imageBuffers.length} slides, ${totalDuration}s`);
    }
