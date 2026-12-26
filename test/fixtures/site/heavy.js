function busy(){const t=performance.now();let x=0;while(performance.now()-t<400){x+=Math.sqrt(x+1)}return x}busy();
