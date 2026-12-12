'use strict';

/* The two statements that write tblSPUmedwar, kept here so a test can run the
 * exact same sql the portal uses (see test/save.test.js). Column list matches
 * the desktop form's SaveImageToDB, plus the image columns when the bytes are
 * actually available. */

const INSERT_CANDIDATE = `
INSERT INTO tblSPUmedwar
  (CPID, SARPANCH_SL, SARPANCH_NAME, SP_DESIGN_PATH, SARPANCH_PHOTO_PATH,
   SP_SYMBOL_PATH, SP_SYMBOL_NAME, Mobile, WARD_NO, MEMBER_NO, MEMBER_NAME,
   MEMBER_SYMBOL_PATH, MEMBER_PHOTO_PATH, MEMBER_SYMBOL_NAME, BOOTHNAME,
   SARPANCH_PHOTO, SP_SYMBOL, MEMBER_PHOTO, MEMBER_SYMBOL, CRE_USR_DT)
VALUES
  (@cpid, @sl, @sarpanchName, @designPath, @sarpanchPhotoPath,
   @spSymbolPath, @spSymbolName, @mobile, @ward, @member, @memberName,
   @memberSymbolPath, @memberPhotoPath, @memberSymbolName, @boothName,
   @spPhoto, @spSymbolImg, @memberPhoto, @memberSymbolImg, getdate())`;

/* imageSet: the image columns that may be overwritten on this save */
function updateCandidate(imageSet) {
  return `
UPDATE tblSPUmedwar
   SET SARPANCH_NAME = @sarpanchName,
       SP_DESIGN_PATH = @designPath,
       SARPANCH_PHOTO_PATH = @sarpanchPhotoPath,
       SP_SYMBOL_PATH = @spSymbolPath,
       SP_SYMBOL_NAME = @spSymbolName,
       Mobile = @mobile,
       MEMBER_NAME = @memberName,
       MEMBER_SYMBOL_PATH = @memberSymbolPath,
       MEMBER_PHOTO_PATH = @memberPhotoPath,
       MEMBER_SYMBOL_NAME = @memberSymbolName,
       BOOTHNAME = @boothName${imageSet && imageSet.length ? ',\n       ' + imageSet.join(',\n       ') : ''}
 WHERE CPID = @cpid AND SARPANCH_SL = @sl AND WARD_NO = @ward AND MEMBER_NO = @member`;
}

const EXISTS_CANDIDATE = `
SELECT 1 AS found FROM tblSPUmedwar
 WHERE CPID = @cpid AND WARD_NO = @ward AND SARPANCH_SL = @sl AND MEMBER_NO = @member`;

const UPDATE_SARPANCH_BLOCK = `
UPDATE tblSPUmedwar
   SET SARPANCH_NAME = @sarpanchName,
       SP_DESIGN_PATH = @designPath,
       SARPANCH_PHOTO_PATH = @sarpanchPhotoPath,
       SP_SYMBOL_PATH = @spSymbolPath,
       SP_SYMBOL_NAME = @spSymbolName,
       Mobile = @mobile,
       BOOTHNAME = @boothName
 WHERE CPID = @cpid AND SARPANCH_SL = @sl`;

module.exports = {
  INSERT_CANDIDATE,
  updateCandidate,
  EXISTS_CANDIDATE,
  UPDATE_SARPANCH_BLOCK
};
