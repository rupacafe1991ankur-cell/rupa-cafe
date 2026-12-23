const multer = require("multer");
const cloudinary = require("cloudinary").v2;

const fileFilter = (req, file, cb) => {
  const allowedTypes = ["image/jpeg", "image/jpg", "image/png", "image/webp"];
  if (allowedTypes.includes(file.mimetype)) {
    cb(null, true);
  } else {
    cb(Object.assign(new Error("Only JPG, PNG and WEBP images are allowed"), {status: 415}), false);
  }
};

cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET
});

const receive = multer({
  storage:multer.memoryStorage(), fileFilter,
  limits:{fileSize:5*1024*1024,files:1,fields:20,parts:22}
});
function validImage({buffer:b,mimetype:type}) {
  if (type==="image/png") return b.subarray(0,8).equals(Buffer.from("89504e470d0a1a0a","hex"));
  if (type==="image/webp") return b.toString("ascii",0,4)==="RIFF" && b.toString("ascii",8,12)==="WEBP";
  return b[0]===255 && b[1]===216 && b[2]===255;
}
const upload = {
  single(field) {
    const parse = receive.single(field);
    return (req,res,next)=>parse(req,res,err=>{
      if (err || !req.file) return next(err);
      if (!validImage(req.file)) return next(Object.assign(new Error("Invalid image format."),{status:415}));
      try {
        cloudinary.uploader.upload_stream({
          folder:"rupa-cafe",resource_type:"image",allowed_formats:["jpg","jpeg","png","webp"]
        },(error,result)=>{
          if (error || !result?.secure_url) return next(Object.assign(new Error("Upload failed"),{http_code:502}));
          req.file = {filename:result.public_id,path:result.secure_url,size:result.bytes};
          next();
        }).end(req.file.buffer);
      } catch (error) {next(error);}
    });
  }
};

async function discardNewUpload(file) {
  if (!file?.filename) return;
  try {
    await cloudinary.uploader.destroy(file.filename, {invalidate:true});
  } catch {
    console.error("Could not remove unused menu upload", file.filename);
  }
}

module.exports = { upload, discardNewUpload };
