import { useEffect, useState } from 'react';
import { listPhotoReviews, loadPhotoReviewImage, type PhotoReviewRecord } from './data/apiClient';

export type ReportPhoto = PhotoReviewRecord & { url:string };
export function useInspectionPhotos(inspectionId?:string, revision=0) {
  const [photos,setPhotos]=useState<ReportPhoto[]>([]);
  const [error,setError]=useState('');
  useEffect(()=>{
    let cancelled=false;
    const urls:string[]=[];
    setPhotos([]);setError('');
    if(inspectionId){
      void (async()=>{
        try{
          const reviews=await listPhotoReviews(inspectionId);
          const loaded:ReportPhoto[]=[];
          for(const review of reviews){
            const blob=await loadPhotoReviewImage(review.id);
            if(cancelled)return;
            const url=URL.createObjectURL(blob);urls.push(url);
            loaded.push({...review,url});
          }
          if(!cancelled)setPhotos(loaded);
        }catch(e){if(!cancelled)setError(e instanceof Error?e.message:'Could not load report photos.');}
      })();
    }
    return ()=>{cancelled=true;urls.forEach(url=>URL.revokeObjectURL(url));};
  },[inspectionId,revision]);
  return {photos,error};
}

export function ReportPhotoGallery({photos}:{photos:ReportPhoto[]}) {
  if(!photos.length)return null;
  return <section className="report-photo-gallery">
    <h3>Inspection photos</h3>
    {photos.map(photo=><figure key={photo.id} style={{margin:'12px 0',breakInside:'avoid'}}>
      <img src={photo.url} alt="Inspection evidence" style={{maxWidth:'100%',maxHeight:320,objectFit:'contain'}}/>
      <figcaption><strong>{photo.outcome==='suspicious'?'Suspicious':'Not detected'}</strong>
        {photo.remarks&&` · ${photo.remarks}`}</figcaption>
    </figure>)}
  </section>;
}
